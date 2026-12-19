import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { MENU_ITEMS, SAVORY_TOPPINGS } from './data/menuData';
import {
  ADMIN_EMAIL,
  DEFAULT_CATEGORIES,
  DEFAULT_OFFERS,
  DEFAULT_SITE_SETTINGS,
} from './data/storeDefaults';
import type {
  CartItem,
  Category,
  MenuItem,
  Offer,
  OrderType,
  SiteSettings,
} from './types';
import { motion, AnimatePresence } from 'motion/react';
import { Search, X, RotateCcw, ShoppingBag, Store, SlidersHorizontal, Tag } from 'lucide-react';
import Header from './components/Header';
import HeroSection from './components/HeroSection';
import CategoryStrip from './components/CategoryStrip';
import FavoritesAndPickupSection from './components/FavoritesAndPickupSection';
import VirtualizedProductGrid from './components/VirtualizedProductGrid';
import SpecialOffersSection from './components/SpecialOffersSection';
import WhyChooseUsSection from './components/WhyChooseUsSection';
import CustomerReviewsSection from './components/CustomerReviewsSection';
import ContactFooterSection from './components/ContactFooterSection';
import DishDetailScreen from './components/DishDetailScreen';
import CartDrawer from './components/CartDrawer';
import LoginModal, { type UserProfile } from './components/LoginModal';
import OrderModal from './components/OrderModal';
import PullToRefresh from './components/PullToRefresh';
import { AdminAuthModal } from './components/AdminAuthModal';
import { AdminDashboard } from './components/AdminDashboard';
import { auth, onAuthStateChanged, fbSignOut } from './lib/firebase';
import {
  type CustomerReview,
  fetchUserSavedPhone,
  getRecentReviews,
  subscribeToReviews,
} from './lib/dbService';
import {
  subscribeToCategories,
  subscribeToOffers,
  subscribeToSiteSettings,
  subscribeToUserFavorites,
  toggleUserFavoriteInFirestore,
} from './lib/storefrontDbService';
import {
  getStoredOrders,
  syncUserOrdersFromCloud,
  clearOrderHistory,
} from './utils/orderStorage';
import { purgeBrowserStorage } from './utils/cryptoService';
import {
  fetchMenuItems,
  subscribeToMenuUpdates,
  syncMenuWithFirestore,
} from './lib/menuDbService';
import { isAdminLoggedIn, verifyAdminWithGoogleToken } from './utils/adminAuth';
import {
  computeToppingsTotal,
  getEffectiveItemPricing,
  resolveBasePriceForSelection,
} from './utils/pricing';
import { getArabicSearchScore } from './utils/arabicSearch';

interface CompactCartEntry {
  menuItemId: string;
  sizeId: string;
  quantity: number;
  toppingIds?: string[];
}

const CART_STORAGE_KEY = 'sultan_cart_v3';
const FAVS_STORAGE_KEY = 'sultan_favs_v1';

export default function App() {
  const [menuItems, setMenuItems] = useState<MenuItem[]>(MENU_ITEMS);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [offers, setOffers] = useState<Offer[]>(DEFAULT_OFFERS);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);

  const [activeCategory, setActiveCategory] = useState(
    () => DEFAULT_CATEGORIES.find((c) => c.id !== 'all' && c.visible !== false)?.id || 'grilled-chicken'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'default' | 'price-asc' | 'price-desc' | 'rating'>('default');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [onlyOffers, setOnlyOffers] = useState(false);
  const [reviews, setReviews] = useState<CustomerReview[]>([]);

  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [spinningItemId, setSpinningItemId] = useState<string | null>(null);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [cartHydrated, setCartHydrated] = useState(false);
  const [orderType, setOrderType] = useState<OrderType>('delivery');
  const [isCartOpen, setIsCartOpen] = useState(false);

  // Favorites (Cloud-synced for signed-in users, local non-PII fallback for guests)
  const [favoriteIdsList, setFavoriteIdsList] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAVS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const favoriteIdsSet = useMemo(() => new Set(favoriteIdsList), [favoriteIdsList]);

  // Official Google OAuth state (optional for customers, strictly enforced for /admin)
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isLoginOpen, setIsLoginOpen] = useState(false);

  // SPA Route /admin support
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.location.pathname.startsWith('/admin') : false
  );
  const [isAdminVerified, setIsAdminVerified] = useState<boolean>(() => isAdminLoggedIn());
  const [isAdminAuthOpen, setIsAdminAuthOpen] = useState(false);

  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [orderModalStep, setOrderModalStep] = useState<'checkout' | 'tracking'>('checkout');
  const [hasActiveOrder, setHasActiveOrder] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const navigateToPath = useCallback((path: '/' | '/admin') => {
    if (typeof window !== 'undefined') {
      if (window.location.pathname !== path) {
        window.history.pushState({}, '', path);
      }
      setIsAdminRoute(path === '/admin');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setIsAdminRoute(window.location.pathname.startsWith('/admin'));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Auth listener + Admin auto-verification for verified ADMIN_EMAIL
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        const cleanName =
          user.displayName && !user.displayName.includes('@')
            ? user.displayName
            : user.email
            ? user.email.split('@')[0]
            : 'عميل Google';
        const profile: UserProfile = {
          uid: user.uid,
          name: cleanName,
          email: user.email || '',
          avatar: user.photoURL || undefined,
          provider: 'google',
          isLoggedIn: true,
        };
        setCurrentUser(profile);

        if (user.email && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
          user
            .getIdToken()
            .then((idToken) => verifyAdminWithGoogleToken(idToken))
            .then((res) => {
              if (res.ok) setIsAdminVerified(true);
            })
            .catch(() => {});
        }

        fetchUserSavedPhone(user.uid)
          .then((savedPhone) => {
            if (savedPhone) {
              setCurrentUser((prev) =>
                prev && prev.uid === user.uid ? { ...prev, phone: savedPhone } : prev
              );
            }
          })
          .catch(() => {});

        syncUserOrdersFromCloud(user.uid, user.email)
          .then((cloudOrders) => {
            setHasActiveOrder(cloudOrders.length > 0);
          })
          .catch(() => {});
      } else {
        clearOrderHistory();
        setCurrentUser(null);
        setHasActiveOrder(false);
        setIsAdminVerified(isAdminLoggedIn());
      }
    });
    return () => unsubscribe();
  }, []);

  // Subscribe to per-user favorites in Firestore when signed in
  useEffect(() => {
    if (!currentUser?.uid) return;
    return subscribeToUserFavorites(currentUser.uid, (cloudFavs) => {
      setFavoriteIdsList(cloudFavs);
    });
  }, [currentUser?.uid]);

  // Persist guest favorites cleanly
  useEffect(() => {
    if (!currentUser?.uid) {
      try {
        localStorage.setItem(FAVS_STORAGE_KEY, JSON.stringify(favoriteIdsList));
      } catch {}
    }
  }, [favoriteIdsList, currentUser?.uid]);

  const serverCatalogVersionRef = useRef<number>(1);

  // Real-time catalog, categories, offers, settings subscriptions (Firestore + Server SSE Broadcast)
  useEffect(() => {
    void purgeBrowserStorage();

    const applyCatalogPayload = (payload: {
      version?: number;
      menuItems?: MenuItem[];
      categories?: Category[];
      offers?: Offer[];
      settings?: SiteSettings;
    }) => {
      if (typeof payload.version === 'number') {
        if (payload.version < serverCatalogVersionRef.current) return;
        serverCatalogVersionRef.current = payload.version;
      }
      if (Array.isArray(payload.menuItems)) {
        setMenuItems(payload.menuItems);
      }
      if (Array.isArray(payload.categories) && payload.categories.length > 0) {
        setCategories(payload.categories);
      }
      if (Array.isArray(payload.offers)) {
        setOffers(payload.offers);
      }
      if (payload.settings && typeof payload.settings === 'object') {
        setSiteSettings((prev) => ({ ...prev, ...payload.settings }));
      }
    };

    fetchMenuItems().then((items) => {
      if (items && items.length > 0 && serverCatalogVersionRef.current <= 1) {
        setMenuItems(items);
      }
    });

    fetch('/api/catalog/snapshot', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.ok && (Number(data.version) > 1 || (Array.isArray(data.offers) && data.offers.length > 0))) {
          applyCatalogPayload(data);
        }
      })
      .catch(() => {});

    const unsubMenu = subscribeToMenuUpdates((updated) => {
      if (updated && updated.length > 0) {
        setMenuItems(updated);
      }
    });
    const unsubCats = subscribeToCategories((cats) => {
      if (cats && cats.length > 0) {
        setCategories(cats);
      }
    });
    const unsubOffers = subscribeToOffers((offs) => {
      if (offs.length > 0 || serverCatalogVersionRef.current <= 1) {
        setOffers(offs);
      }
    });
    const unsubSettings = subscribeToSiteSettings((s) => {
      if (serverCatalogVersionRef.current <= 1) {
        setSiteSettings(s);
      }
    });

    getRecentReviews().then((data) => {
      if (data && data.length > 0) {
        setReviews(data);
      }
    });
    const unsubReviews = subscribeToReviews((liveReviews) => {
      setReviews(liveReviews);
    });

    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource('/api/catalog/stream');
      eventSource.addEventListener('catalog_update', (evt) => {
        try {
          const parsed = JSON.parse((evt as MessageEvent).data);
          applyCatalogPayload(parsed);
        } catch {}
      });
    } catch {}

    return () => {
      unsubMenu();
      unsubCats();
      unsubOffers();
      unsubSettings();
      unsubReviews();
      if (eventSource) {
        eventSource.close();
      }
    };
  }, []);

  // Hydrate compact cart from localStorage and keep prices synced with live menu/offers/categories
  useEffect(() => {
    if (!cartHydrated) {
      try {
        const raw = localStorage.getItem(CART_STORAGE_KEY);
        const parsed = raw ? (JSON.parse(raw) as CompactCartEntry[]) : [];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const hydrated: CartItem[] = [];
          for (const entry of parsed) {
            const dish = menuItems.find((m) => m.id === entry.menuItemId);
            if (!dish || dish.available === false) continue;
            const { basePrice, sizeName } = resolveBasePriceForSelection(dish, entry.sizeId);
            const pricing = getEffectiveItemPricing(dish, basePrice, categories, offers);
            const tIds = Array.isArray(entry.toppingIds) ? entry.toppingIds : [];
            const toppingNames = tIds
              .map((id) => SAVORY_TOPPINGS.find((t) => t.id === id || t.name === id)?.name)
              .filter(Boolean) as string[];
            const toppingsCost =
              dish.category === 'drinks' || dish.category === 'appetizers'
                ? 0
                : computeToppingsTotal(tIds, SAVORY_TOPPINGS);

            hydrated.push({
              id: `${dish.id}-${entry.sizeId}-${tIds.join('_')}`,
              menuItemId: dish.id,
              name: dish.name,
              price: pricing.finalPrice + toppingsCost,
              originalPrice:
                pricing.discountPercent > 0 ? pricing.originalPrice + toppingsCost : undefined,
              discountPercent: pricing.discountPercent || undefined,
              quantity: Math.max(1, Math.min(99, Number(entry.quantity) || 1)),
              sizeId: entry.sizeId,
              sizeName,
              image: dish.image,
              description: dish.description,
              category: dish.category,
              toppings: toppingNames,
              toppingIds: tIds,
            });
          }
          setCartItems(hydrated);
        }
      } catch {}
      setCartHydrated(true);
    } else {
      // Re-sync existing cart item prices whenever offers/categories/menu update
      setCartItems((prev) =>
        prev.map((ci) => {
          const dish = menuItems.find((m) => m.id === ci.menuItemId);
          if (!dish) return ci;
          const { basePrice } = resolveBasePriceForSelection(dish, ci.sizeId);
          const pricing = getEffectiveItemPricing(dish, basePrice, categories, offers);
          const tIds = ci.toppingIds || ci.toppings || [];
          const toppingsCost =
            dish.category === 'drinks' || dish.category === 'appetizers'
              ? 0
              : computeToppingsTotal(tIds, SAVORY_TOPPINGS);
          return {
            ...ci,
            name: dish.name,
            image: dish.image,
            price: pricing.finalPrice + toppingsCost,
            originalPrice:
              pricing.discountPercent > 0 ? pricing.originalPrice + toppingsCost : undefined,
            discountPercent: pricing.discountPercent || undefined,
          };
        })
      );
    }
  }, [menuItems, categories, offers, cartHydrated]);

  // Persist compact cart structure whenever cartItems change
  useEffect(() => {
    if (!cartHydrated) return;
    try {
      const compact: CompactCartEntry[] = cartItems.map((ci) => ({
        menuItemId: ci.menuItemId,
        sizeId: ci.sizeId,
        quantity: ci.quantity,
        toppingIds: ci.toppingIds,
      }));
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(compact));
    } catch {}
  }, [cartItems, cartHydrated]);

  useEffect(() => {
    const checkActiveOrders = () => {
      try {
        const orders = getStoredOrders();
        setHasActiveOrder(orders.length > 0);
      } catch {}
    };
    checkActiveOrders();
    window.addEventListener('sultan-orders-updated', checkActiveOrders);
    return () => window.removeEventListener('sultan-orders-updated', checkActiveOrders);
  }, [isOrderModalOpen]);

  const [globalCartAnim, setGlobalCartAnim] = useState<{
    active: boolean;
    phase: 'basket_in' | 'item_falling' | 'basket_expanded' | 'done';
    image: string;
    startX: number;
    startY: number;
    startSize: number;
  } | null>(null);
  const [isCartVibrating, setIsCartVibrating] = useState(false);
  const jumpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const visibleOrderedCategories = useMemo(
    () =>
      categories
        .filter((c) => c.id !== 'all' && c.visible !== false)
        .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99)),
    [categories]
  );

  const categoryOrderIds = useMemo(
    () => visibleOrderedCategories.map((c) => c.id),
    [visibleOrderedCategories]
  );

  // Keep activeCategory locked to an existing visible category (never 'all')
  useEffect(() => {
    if (
      visibleOrderedCategories.length > 0 &&
      !visibleOrderedCategories.some((c) => c.id === activeCategory)
    ) {
      setActiveCategory(visibleOrderedCategories[0].id);
    }
  }, [visibleOrderedCategories, activeCategory]);

  const handleToggleFavorite = useCallback(
    async (itemId: string) => {
      const shouldFav = !favoriteIdsSet.has(itemId);
      setFavoriteIdsList((prev) =>
        shouldFav ? [...new Set([itemId, ...prev])] : prev.filter((id) => id !== itemId)
      );
      if (currentUser?.uid) {
        toggleUserFavoriteInFirestore(currentUser.uid, itemId, shouldFav).catch(() => {});
      }
    },
    [favoriteIdsSet, currentUser?.uid]
  );

  const favoriteItems = useMemo(
    () => menuItems.filter((m) => favoriteIdsSet.has(m.id)),
    [menuItems, favoriteIdsSet]
  );

  const filteredItems = useMemo(() => {
    const visibleCatSet = new Set(categoryOrderIds);
    const catMap = new Map<string, Category>();
    categories.forEach((c) => catMap.set(c.id, c));

    let items = menuItems.filter((item) => visibleCatSet.has(item.category));
    const q = searchQuery.trim();
    const scoreMap = new Map<string, number>();

    if (q) {
      items = items.filter((item) => {
        const catObj = catMap.get(item.category);
        const catText = catObj ? catObj.name : item.category;
        const sizeNames = (item.sizes || []).map((s) => s.name).join(' ');
        const score = getArabicSearchScore(
          q,
          item.name,
          `${item.description || ''} ${sizeNames}`,
          catText
        );
        if (score > 0) {
          scoreMap.set(item.id, score);
          return true;
        }
        return false;
      });
    } else {
      items = items.filter((item) => item.category === activeCategory);
    }

    if (onlyAvailable) {
      items = items.filter((item) => item.available !== false);
    }

    if (onlyOffers) {
      items = items.filter((item) => {
        const pricing = getEffectiveItemPricing(item, item.defaultPrice, categories, offers);
        return pricing.discountPercent > 0;
      });
    }

    const sorted = [...items];
    if (sortBy === 'price-asc') {
      sorted.sort((a, b) => a.defaultPrice - b.defaultPrice);
    } else if (sortBy === 'price-desc') {
      sorted.sort((a, b) => b.defaultPrice - a.defaultPrice);
    } else if (sortBy === 'rating') {
      sorted.sort((a, b) => b.rating - a.rating);
    } else if (q) {
      sorted.sort((a, b) => {
        const diff = (scoreMap.get(b.id) || 0) - (scoreMap.get(a.id) || 0);
        return diff !== 0 ? diff : b.rating - a.rating;
      });
    } else {
      sorted.sort((a, b) => b.rating - a.rating);
    }

    return sorted;
  }, [
    menuItems,
    activeCategory,
    onlyAvailable,
    onlyOffers,
    searchQuery,
    sortBy,
    categories,
    offers,
    categoryOrderIds,
  ]);

  const [selectedItemCoords, setSelectedItemCoords] = useState<{
    x: number;
    y: number;
    size: number;
  } | null>(null);

  const handleItemClick = useCallback(
    (item: MenuItem, coords?: { x: number; y: number; size: number }) => {
      setSpinningItemId(item.id);
      setSelectedItemCoords(coords || null);
      setSelectedItem(item);
    },
    []
  );

  const handlePullToRefresh = useCallback(async () => {
    try {
      const fresh = await syncMenuWithFirestore();
      if (fresh && fresh.length > 0) {
        setMenuItems(fresh);
      }
    } catch {}
  }, []);

  const handleAddToCart = useCallback(
    (
      item: CartItem,
      startX: number,
      startY: number,
      startSize: number = 140,
      customImg?: string,
      skipFlyAnimation: boolean = false
    ) => {
      setCartItems((prev) => {
        const existing = prev.find(
          (i) =>
            i.menuItemId === item.menuItemId &&
            i.sizeId === item.sizeId &&
            (i.toppingIds || []).join(',') === (item.toppingIds || []).join(',')
        );
        if (existing) {
          return prev.map((i) =>
            i.id === existing.id ? { ...i, quantity: i.quantity + item.quantity } : i
          );
        }
        return [...prev, item];
      });

      if (skipFlyAnimation) {
        setIsCartVibrating(false);
        setSelectedItem(null);
        setSpinningItemId(null);
        return;
      }

      const resolvedImg = customImg || item.image || '/dishes/grill_chicken.webp';
      const initX = startX || (typeof window !== 'undefined' ? window.innerWidth / 2 : 200);
      const initY = startY || (typeof window !== 'undefined' ? window.innerHeight / 2 : 300);

      setGlobalCartAnim({
        active: true,
        phase: 'basket_in',
        image: resolvedImg,
        startX: initX,
        startY: initY,
        startSize: Math.min(startSize || 130, 160),
      });

      if (jumpTimerRef.current) clearTimeout(jumpTimerRef.current);

      setTimeout(() => {
        setGlobalCartAnim((prev) => (prev ? { ...prev, phase: 'item_falling' } : null));
      }, 90);

      setTimeout(() => {
        setGlobalCartAnim((prev) => (prev ? { ...prev, phase: 'basket_expanded' } : null));
        setIsCartVibrating(true);
        setTimeout(() => setIsCartVibrating(false), 450);
      }, 480);

      setTimeout(() => {
        setGlobalCartAnim((prev) => (prev ? { ...prev, phase: 'done' } : null));
        setTimeout(() => {
          setGlobalCartAnim(null);
        }, 260);
      }, 920);

      setSelectedItem(null);
      setSpinningItemId(null);
    },
    []
  );

  const handleQuickAddFavorite = useCallback(
    (dish: MenuItem) => {
      if (dish.available === false) return;
      const defaultSize = dish.sizes[0] || {
        id: 'medium',
        name: 'قياسي',
        price: dish.defaultPrice,
      };
      const pricing = getEffectiveItemPricing(dish, defaultSize.price, categories, offers);
      handleAddToCart(
        {
          id: `${dish.id}-${defaultSize.id}`,
          menuItemId: dish.id,
          name: dish.name,
          price: pricing.finalPrice,
          originalPrice: pricing.discountPercent > 0 ? pricing.originalPrice : undefined,
          discountPercent: pricing.discountPercent || undefined,
          quantity: 1,
          sizeId: defaultSize.id,
          sizeName: defaultSize.name,
          image: dish.image,
          description: dish.description,
          category: dish.category,
          toppings: [],
          toppingIds: [],
        },
        typeof window !== 'undefined' ? window.innerWidth / 2 : 200,
        typeof window !== 'undefined' ? window.innerHeight / 2 : 300,
        120,
        dish.image
      );
    },
    [categories, offers, handleAddToCart]
  );

  const handleViewCartItem = useCallback(
    (menuItemId: string) => {
      const found = menuItems.find((m) => m.id === menuItemId);
      if (found) {
        setIsCartOpen(false);
        setSelectedItem(found);
      }
    },
    [menuItems]
  );

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
  };

  const scrollToSection = useCallback((sectionId: string) => {
    const el =
      document.getElementById(sectionId) ||
      (sectionId === 'offers-section' ? document.getElementById('hero-section') : null);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const handleLoginSuccess = useCallback((user: UserProfile) => {
    setCurrentUser(user);
    setIsLoginOpen(false);
  }, []);

  const handleLogout = useCallback(() => {
    clearOrderHistory();
    fbSignOut(auth).catch(() => {});
    setCurrentUser(null);
    setHasActiveOrder(false);
    setIsLoginOpen(false);
  }, []);

  const cartItemCount = cartItems.reduce((acc, item) => acc + item.quantity, 0);
  const cartSubtotal = cartItems.reduce((acc, item) => acc + item.price * item.quantity, 0);

  // ==========================
  // DEDICATED /admin SPA ROUTE
  // ==========================
  if (isAdminRoute) {
    if (isAdminVerified) {
      return (
        <AdminDashboard
          embeddedMode
          isOpen
          menuItems={menuItems}
          categories={categories}
          offers={offers}
          settings={siteSettings}
          onClose={() => navigateToPath('/')}
          onRefreshMenu={() => {
            fetchMenuItems().then((items) => {
              if (items && items.length > 0) setMenuItems(items);
            });
          }}
        />
      );
    }

    return (
      <AdminAuthModal
        embeddedMode
        isOpen
        onClose={() => navigateToPath('/')}
        onSuccess={() => setIsAdminVerified(true)}
      />
    );
  }

  const activeCategoryObj =
    visibleOrderedCategories.find((c) => c.id === activeCategory) || visibleOrderedCategories[0];

  return (
    <div
      className="min-h-screen bg-[#111113] text-white flex flex-col selection:bg-[#D92B2B] selection:text-white relative overflow-x-hidden font-sans"
      dir="rtl"
    >
      {/* 1. HEADER / NAVIGATION */}
      <Header
        cartCount={cartItemCount}
        favoritesCount={favoriteIdsList.length}
        hasActiveOrder={hasActiveOrder}
        isCartVibrating={isCartVibrating}
        currentUser={currentUser}
        onOpenMenuSection={() => scrollToSection('categories-section')}
        onOpenSearch={() => {
          scrollToSection('products-section');
          setTimeout(() => searchInputRef.current?.focus(), 350);
        }}
        onOpenFavorites={() => scrollToSection('favorites-pickup-section')}
        onOpenCart={() => {
          setIsCartVibrating(false);
          setIsCartOpen(true);
        }}
        onOpenTracking={() => {
          setOrderModalStep('tracking');
          setIsOrderModalOpen(true);
        }}
        onOpenLogin={() => setIsLoginOpen(true)}
        onNavigateAdmin={() => navigateToPath('/admin')}
        onScrollToSection={scrollToSection}
      />

      {/* 2. HERO SECTION */}
      <HeroSection
        settings={siteSettings}
        offers={offers}
        categories={categories}
        onOrderNow={() => scrollToSection('products-section')}
        onExploreMenu={() => scrollToSection('categories-section')}
        onSelectOfferAction={(categoryId, onlyOffersFlag) => {
          setSearchQuery('');
          if (categoryId && categoryId !== 'all') {
            setOnlyOffers(Boolean(onlyOffersFlag));
            setActiveCategory(categoryId);
          } else {
            const firstOfferedCat =
              visibleOrderedCategories.find((c) => Number(c.discountPercent || 0) > 0)?.id ||
              visibleOrderedCategories[0]?.id ||
              'shawarma-sandwiches';
            setActiveCategory(firstOfferedCat);
            setOnlyOffers(Boolean(onlyOffersFlag));
          }
          scrollToSection('products-section');
        }}
      />

      {/* 3. MAIN FOOD CATEGORIES */}
      <CategoryStrip
        categories={categories}
        offers={offers}
        activeCategory={activeCategory}
        onSelectCategory={(catId) => {
          setActiveCategory(catId);
          scrollToSection('products-section');
        }}
      />

      {/* 4. FAVORITES & PICKUP */}
      <FavoritesAndPickupSection
        favoriteItems={favoriteItems}
        categories={categories}
        offers={offers}
        settings={siteSettings}
        onToggleFavorite={handleToggleFavorite}
        onSelectDish={(dish) => handleItemClick(dish)}
        onQuickAddFavorite={handleQuickAddFavorite}
        onStartPickupOrder={() => {
          setOrderType('pickup');
          if (cartItems.length > 0) {
            setOrderModalStep('checkout');
            setIsOrderModalOpen(true);
          } else {
            scrollToSection('products-section');
          }
        }}
      />

      {/* 5. SELECTED CATEGORY PRODUCTS + SEARCH & FILTERS */}
      <section
        id="products-section"
        className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-10 flex-grow"
      >
        {/* Active Pickup Mode Banner (when chosen from Pickup section) */}
        <AnimatePresence>
          {orderType === 'pickup' && (
            <motion.div
              initial={{ opacity: 0, y: -10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="mb-5 bg-[#1B1C20] border border-[#D92B2B]/40 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5">
                <Store className="w-5 h-5 text-red-400 shrink-0" />
                <div>
                  <p className="text-xs sm:text-sm font-bold text-white">
                    وضع الاستلام من المطعم مفعّل (بدون رسوم توصيل)
                  </p>
                  <p className="text-[11px] text-[#BDBDBD]">
                    أضف وجباتك للسلة وأكمل الطلب للاستلام مباشرة من فرع ديروط
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOrderType('delivery')}
                className="text-xs font-bold text-[#BDBDBD] hover:text-white bg-[#23252C] px-3 py-1.5 rounded-lg cursor-pointer transition-colors"
              >
                تغيير إلى توصيل
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Section Title & Search / Filter Toolbar */}
        <div className="bg-[#16171B] border border-white/[0.08] rounded-2xl p-4 sm:p-5 mb-7 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <span className="text-xs font-semibold text-red-400">
                {searchQuery.trim() ? 'نتائج البحث في الأقسام' : 'أصناف القسم المختار'}
              </span>
              <h2
                className="text-xl sm:text-2xl font-bold text-white mt-0.5"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {searchQuery.trim()
                  ? `نتائج البحث: "${searchQuery.trim()}"`
                  : activeCategoryObj?.name || 'أصناف القسم'}
              </h2>
              {!searchQuery.trim() && activeCategoryObj?.subtitle && (
                <p className="text-xs text-[#BDBDBD] mt-1">{activeCategoryObj.subtitle}</p>
              )}
            </div>

            {/* Search Input */}
            <div className="relative w-full md:w-96">
              <div className="relative flex items-center bg-[#111113] border border-white/[0.1] focus-within:border-[#D92B2B] rounded-xl px-3.5 py-2.5 transition-colors">
                <Search className="w-4 h-4 text-[#8E8E8E] shrink-0 ml-2.5" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder="ابحث عن وجبتك (فرخة، شاورما، بروستد، كريب...)"
                  className="w-full bg-transparent text-white placeholder-[#707070] text-xs sm:text-sm font-medium focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="مسح البحث"
                    className="w-6 h-6 rounded-full bg-[#23252C] hover:bg-[#32343D] flex items-center justify-center text-[#BDBDBD] shrink-0 mr-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Sort & Filter Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyAvailable((v) => !v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  onlyAvailable
                    ? 'bg-[#D92B2B] border-red-400 text-white'
                    : 'bg-[#23252C] border-white/[0.08] text-[#BDBDBD] hover:text-white'
                }`}
              >
                المتاح فقط
              </button>

              <button
                type="button"
                onClick={() => setOnlyOffers((v) => !v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1 ${
                  onlyOffers
                    ? 'bg-[#D92B2B] border-red-400 text-white'
                    : 'bg-[#23252C] border-white/[0.08] text-[#BDBDBD] hover:text-white'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                <span>العروض فقط</span>
              </button>

              {(searchQuery || onlyAvailable || onlyOffers || sortBy !== 'default') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setOnlyAvailable(false);
                    setOnlyOffers(false);
                    setSortBy('default');
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#23252C] hover:bg-[#2F313B] text-red-400 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>إعادة ضبط الفلاتر</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#8E8E8E]" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                aria-label="ترتيب المنتجات"
                className="bg-[#111113] border border-white/[0.1] rounded-lg px-3 py-1.5 text-xs text-white outline-none cursor-pointer"
              >
                <option value="default">الترتيب الافتراضي</option>
                <option value="rating">الأعلى تقييماً</option>
                <option value="price-asc">السعر: من الأقل للأعلى</option>
                <option value="price-desc">السعر: من الأعلى للأقل</option>
              </select>
            </div>
          </div>
        </div>

        {/* Empty Search State or Selected Category Product Grid */}
        {filteredItems.length === 0 ? (
          <div className="w-full bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-10 text-center my-4 flex flex-col items-center">
            <div className="w-14 h-14 rounded-full bg-[#23252C] flex items-center justify-center text-red-400 mb-3">
              <Search className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-white mb-1">
              لا توجد أصناف مطابقة للبحث أو التصفية
            </h3>
            <p className="text-xs text-[#BDBDBD] max-w-sm mb-4 leading-relaxed">
              جرب البحث بكلمة أخرى أو أعد ضبط الفلاتر لعرض وجبات القسم المختار.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setOnlyAvailable(false);
                setOnlyOffers(false);
                setSortBy('default');
              }}
              className="px-5 py-2.5 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-white text-xs font-extrabold transition-colors cursor-pointer"
            >
              عرض أصناف القسم
            </button>
          </div>
        ) : (
          <PullToRefresh onRefresh={handlePullToRefresh}>
            <VirtualizedProductGrid
              items={filteredItems}
              categories={categories}
              offers={offers}
              favoriteIds={favoriteIdsSet}
              onToggleFavorite={handleToggleFavorite}
              categoryKey={searchQuery.trim() ? 'search' : activeCategory}
              spinningItemId={spinningItemId}
              onItemClick={handleItemClick}
              onAddToCart={handleAddToCart}
            />
          </PullToRefresh>
        )}
      </section>

      {/* 6. SPECIAL OFFERS (Admin-created valid offers only) */}
      <SpecialOffersSection
        offers={offers}
        categories={categories}
        onApplyOfferCategory={(catId) => {
          const targetCat =
            catId && catId !== 'all'
              ? catId
              : visibleOrderedCategories[0]?.id || 'grilled-chicken';
          setSearchQuery('');
          setActiveCategory(targetCat);
          scrollToSection('products-section');
        }}
      />

      {/* 7. WHY CHOOSE US */}
      <WhyChooseUsSection />

      {/* 8. CUSTOMER REVIEWS */}
      <CustomerReviewsSection
        menuItems={menuItems}
        sharedReviews={reviews}
        currentUser={currentUser}
        onRequireLogin={() => setIsLoginOpen(true)}
      />

      {/* 9. CONTACT US & FOOTER */}
      <ContactFooterSection settings={siteSettings} onScrollToSection={scrollToSection} />

      {/* Compact Mobile Floating Cart Bar when cart has items */}
      <AnimatePresence>
        {cartItems.length > 0 && !isCartOpen && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className="sm:hidden fixed bottom-4 inset-x-4 z-[140]"
          >
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => setIsCartOpen(true)}
              className="w-full h-14 px-4 rounded-2xl bg-[#D92B2B] hover:bg-[#EF4444] text-white shadow-[0_14px_32px_rgba(217,43,43,0.35)] border border-red-400/40 flex items-center justify-between cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-black/15 flex items-center justify-center">
                  <ShoppingBag className="w-4 h-4" />
                </div>
                <span className="text-xs font-extrabold">
                  عرض السلة ({cartItemCount} {cartItemCount === 1 ? 'صنف' : 'أصناف'})
                </span>
              </div>
              <span className="text-sm font-extrabold tabular-nums">{cartSubtotal} ج.م</span>
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dish Detail Screen */}
      <AnimatePresence>
        {selectedItem && (
          <DishDetailScreen
            key={selectedItem.id}
            item={selectedItem}
            categories={categories}
            offers={offers}
            reviews={reviews}
            currentUser={currentUser}
            onRequireLogin={() => setIsLoginOpen(true)}
            isFavorite={favoriteIdsSet.has(selectedItem.id)}
            onToggleFavorite={handleToggleFavorite}
            onClose={() => {
              setSelectedItem(null);
              setSpinningItemId(null);
              setSelectedItemCoords(null);
            }}
            onAdd={handleAddToCart}
            initialCoords={selectedItemCoords}
          />
        )}
      </AnimatePresence>

      {/* Cart Drawer */}
      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cartItems}
        setItems={setCartItems}
        orderType={orderType}
        onOrderTypeChange={setOrderType}
        onViewItem={handleViewCartItem}
        onCheckout={() => {
          setIsCartOpen(false);
          setOrderModalStep('checkout');
          setIsOrderModalOpen(true);
        }}
      />

      {/* Optional Customer Google Account Modal */}
      <LoginModal
        isOpen={isLoginOpen}
        onClose={() => setIsLoginOpen(false)}
        currentUser={currentUser}
        onLoginSuccess={handleLoginSuccess}
        onLogout={handleLogout}
        mandatory={false}
      />

      {/* Checkout & Order Tracking Modal */}
      <OrderModal
        isOpen={isOrderModalOpen}
        onClose={() => setIsOrderModalOpen(false)}
        items={cartItems}
        currentUser={currentUser}
        initialStep={orderModalStep}
        orderType={orderType}
        onOrderTypeChange={setOrderType}
        settings={siteSettings}
        onOrderCompleted={() => {
          setCartItems([]);
          setHasActiveOrder(true);
        }}
      />

      {/* Add-to-Cart Fly Animation */}
      <AnimatePresence>
        {globalCartAnim && globalCartAnim.active && (
          <div className="fixed inset-0 z-[300] pointer-events-none">
            <motion.div
              initial={{
                x: globalCartAnim.startX - globalCartAnim.startSize / 2,
                y: globalCartAnim.startY - globalCartAnim.startSize / 2,
                scale: 1,
                rotate: 0,
                opacity: 1,
              }}
              animate={
                globalCartAnim.phase === 'item_falling' ||
                globalCartAnim.phase === 'basket_expanded' ||
                globalCartAnim.phase === 'done'
                  ? {
                      x: typeof window !== 'undefined' ? window.innerWidth / 2 - 20 : 200,
                      y: typeof window !== 'undefined' ? window.innerHeight - 120 : 500,
                      scale: 0.16,
                      rotate: 180,
                      opacity: [1, 1, 0.3, 0],
                    }
                  : {
                      x: globalCartAnim.startX - globalCartAnim.startSize / 2,
                      y: globalCartAnim.startY - globalCartAnim.startSize / 2,
                      scale: 1,
                      rotate: 0,
                      opacity: 1,
                    }
              }
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              style={{
                position: 'fixed',
                width: globalCartAnim.startSize,
                height: globalCartAnim.startSize,
                zIndex: 310,
              }}
              className="flex items-center justify-center bg-transparent select-none pointer-events-none"
            >
              <img
                src={globalCartAnim.image}
                alt="Product"
                loading="eager"
                decoding="async"
                className="w-full h-full object-contain select-none pointer-events-none"
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Legacy Admin Modal Fallback (if triggered via shortcut) */}
      {isAdminAuthOpen && (
        <AdminAuthModal
          isOpen={isAdminAuthOpen}
          onClose={() => setIsAdminAuthOpen(false)}
          onSuccess={() => {
            setIsAdminAuthOpen(false);
            setIsAdminVerified(true);
            navigateToPath('/admin');
          }}
        />
      )}
    </div>
  );
}
