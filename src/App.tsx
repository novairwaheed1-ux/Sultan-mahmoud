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
  OrderLocation,
  OrderType,
  SiteSettings,
} from './types';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertTriangle,
  LocateFixed,
  MapPin,
  ShoppingCart,
  Store,
  UtensilsCrossed,
  X,
} from 'lucide-react';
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
import DeliveryPortal from './components/DeliveryPortal';
import {
  createOrderLocationPayload,
  getGeolocationPermissionState,
  requestBrowserGeolocation,
  reverseGeocodeCoords,
} from './utils/geolocation';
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

  const [activeCategory, setActiveCategory] = useState<string | null>(null);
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

  // SPA Route /admin & /delivery support
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.location.pathname.startsWith('/admin') : false
  );
  const [isDeliveryRoute, setIsDeliveryRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.location.pathname.startsWith('/delivery') : false
  );
  const [isAdminVerified, setIsAdminVerified] = useState<boolean>(() => isAdminLoggedIn());
  const [isAdminAuthOpen, setIsAdminAuthOpen] = useState(false);

  // Real GPS geolocation state (requested automatically on initial site load; silent if declined)
  const [userLocation, setUserLocation] = useState<OrderLocation | null>(null);
  const [geoStatus, setGeoStatus] = useState<
    'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable'
  >('idle');
  const [geoNotice, setGeoNotice] = useState<string | null>(null);
  const [geoDismissed, setGeoDismissed] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && sessionStorage.getItem('sultan_geo_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [orderModalStep, setOrderModalStep] = useState<'checkout' | 'tracking'>('checkout');
  const [hasActiveOrder, setHasActiveOrder] = useState(false);

  const navigateToPath = useCallback((path: '/' | '/admin' | '/delivery') => {
    if (typeof window !== 'undefined') {
      if (window.location.pathname !== path) {
        window.history.pushState({}, '', path);
      }
      setIsAdminRoute(path === '/admin');
      setIsDeliveryRoute(path === '/delivery');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setIsAdminRoute(window.location.pathname.startsWith('/admin'));
      setIsDeliveryRoute(window.location.pathname.startsWith('/delivery'));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Google Maps Case A Quota Exceeded global listener
  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const refreshUserLocation = useCallback(async (isManualClick = false) => {
    if (isManualClick) {
      setGeoDismissed(false);
      try {
        sessionStorage.removeItem('sultan_geo_dismissed');
      } catch {}
    }
    setGeoStatus('requesting');
    setGeoNotice(null);
    const geoRes = await requestBrowserGeolocation(10000);
    if (geoRes.ok && typeof geoRes.lat === 'number' && typeof geoRes.lng === 'number') {
      const baseLoc = createOrderLocationPayload(geoRes.lat, geoRes.lng, 'gps', geoRes.accuracy);
      setUserLocation(baseLoc);
      setGeoStatus('granted');
      setGeoDismissed(false);
      try {
        sessionStorage.removeItem('sultan_geo_dismissed');
      } catch {}
      const rev = await reverseGeocodeCoords(geoRes.lat, geoRes.lng);
      setUserLocation(
        createOrderLocationPayload(
          geoRes.lat,
          geoRes.lng,
          'gps',
          geoRes.accuracy,
          rev.formattedAddress
        )
      );
    } else if (geoRes.errorCode === 'permission_denied' || geoRes.errorCode === 'policy_blocked') {
      setGeoStatus('denied');
      // If user refused on entry, drop it quietly ("ولو المستخدم رفض خلاص")
      if (!isManualClick || geoRes.errorCode === 'permission_denied') {
        setGeoDismissed(true);
        try {
          sessionStorage.setItem('sultan_geo_dismissed', '1');
        } catch {}
      } else {
        setGeoNotice(geoRes.errorMessage || null);
      }
    } else {
      setGeoStatus('unavailable');
      setGeoNotice(
        geoRes.errorMessage ||
          'تعذر التقاط موقعك تلقائياً الآن، يمكنك إعادة المحاولة أو تحديد نقطتك على الخريطة عند الطلب.'
      );
    }
  }, []);

  // Prompt user for real browser GPS permission on initial page load unless previously refused
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname.startsWith('/delivery') || window.location.pathname.startsWith('/admin')) {
      return;
    }
    let cancelled = false;
    (async () => {
      const permState = await getGeolocationPermissionState();
      if (cancelled) return;
      if (permState === 'denied') {
        setGeoStatus('denied');
        setGeoDismissed(true);
        try {
          sessionStorage.setItem('sultan_geo_dismissed', '1');
        } catch {}
        return;
      }
      if (permState !== 'granted' && sessionStorage.getItem('sultan_geo_dismissed') === '1') {
        return;
      }
      void refreshUserLocation(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshUserLocation]);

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
          setIsAdminVerified(true);
          user
            .getIdToken()
            .then((idToken) => verifyAdminWithGoogleToken(idToken))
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
      eventSource.addEventListener('stream_mode', (evt) => {
        try {
          const parsed = JSON.parse((evt as MessageEvent).data);
          if (parsed?.mode === 'oneshot') {
            eventSource?.close();
            eventSource = null;
          }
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

  // Reset activeCategory to null (Full Menu) if a selected category disappears
  useEffect(() => {
    if (
      activeCategory &&
      visibleOrderedCategories.length > 0 &&
      !visibleOrderedCategories.some((c) => c.id === activeCategory)
    ) {
      setActiveCategory(null);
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
    const catRank = new Map<string, number>();
    categoryOrderIds.forEach((id, idx) => catRank.set(id, idx));

    let items = menuItems.filter((item) => visibleCatSet.has(item.category));
    if (activeCategory) {
      items = items.filter((item) => item.category === activeCategory);
    }

    return [...items].sort((a, b) => {
      if (!activeCategory) {
        const diff = (catRank.get(a.category) ?? 99) - (catRank.get(b.category) ?? 99);
        if (diff !== 0) return diff;
      }
      return (b.rating || 0) - (a.rating || 0);
    });
  }, [menuItems, activeCategory, categoryOrderIds]);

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

      const resolvedImg =
        customImg ||
        item.image ||
        '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp';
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
  // DEDICATED /delivery SPA ROUTE
  // ==========================
  if (isDeliveryRoute) {
    return (
      <>
        {mapsQuotaExceeded && (
          <div
            dir="rtl"
            className="sticky top-0 z-[350] bg-amber-950/95 border-b border-amber-500/50 px-4 py-2 text-center text-xs font-bold text-amber-100 flex flex-wrap items-center justify-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              تم بلوغ الحد اليومي لخدمة خرائط Google؛ يمكنك استخدام الإحداثيات وروابط التوجيه الخارجية مباشرة.
            </span>
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline text-amber-300 hover:text-white"
            >
              تفاصيل الحصة اليومية
            </a>
          </div>
        )}
        <DeliveryPortal onBackHome={() => navigateToPath('/')} />
      </>
    );
  }

  // ==========================
  // DEDICATED /admin SPA ROUTE
  // ==========================
  if (isAdminRoute) {
    if (isAdminVerified) {
      return (
        <>
          {mapsQuotaExceeded && (
            <div
              dir="rtl"
              className="sticky top-0 z-[350] bg-amber-950/95 border-b border-amber-500/50 px-4 py-2 text-center text-xs font-bold text-amber-100 flex flex-wrap items-center justify-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>تم بلوغ الحد اليومي لخدمة خرائط Google؛ يتم عرض الإحداثيات وروابط التوجيه المباشرة.</span>
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-amber-300 hover:text-white"
              >
                تفاصيل الحصة اليومية
              </a>
            </div>
          )}
          <AdminDashboard
            embeddedMode
            isOpen
            menuItems={menuItems}
            categories={categories}
            offers={offers}
            settings={siteSettings}
            onClose={() => navigateToPath('/')}
            onNavigateDelivery={() => navigateToPath('/delivery')}
            onRefreshMenu={() => {
              fetchMenuItems().then((items) => {
                if (items && items.length > 0) setMenuItems(items);
              });
            }}
          />
        </>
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

  const activeCategoryObj = activeCategory
    ? visibleOrderedCategories.find((c) => c.id === activeCategory) || null
    : null;

  return (
    <div
      className="min-h-screen bg-[#111113] text-white flex flex-col selection:bg-[#D92B2B] selection:text-white relative overflow-x-hidden font-sans"
      dir="rtl"
    >
      {/* Google Maps API Quota Banner (Case A Defense) */}
      {mapsQuotaExceeded && (
        <div className="sticky top-0 z-[350] bg-amber-950/95 border-b border-amber-500/50 px-4 py-2 text-center text-xs font-bold text-amber-100 flex flex-wrap items-center justify-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            تم الوصول للحد اليومي المجاني لخرائط Google؛ لا يزال بإمكانك استخدام GPS وتحديد موقعك والإحداثيات بدون أي انقطاع.
          </span>
          <a
            href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
            target="_blank"
            rel="noopener noreferrer"
            className="underline text-amber-300 hover:text-white"
          >
            التفاصيل
          </a>
        </div>
      )}
      {/* 1. HEADER / NAVIGATION */}
      <Header
        cartCount={cartItemCount}
        favoritesCount={favoriteIdsList.length}
        hasActiveOrder={hasActiveOrder}
        isCartVibrating={isCartVibrating}
        currentUser={currentUser}
        onOpenMenuSection={() => scrollToSection('categories-section')}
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
        categories={categories}
        onOrderNow={() => scrollToSection('products-section')}
        onExploreMenu={() => scrollToSection('categories-section')}
        onSelectOfferAction={(categoryId) => {
          setActiveCategory(categoryId && categoryId !== 'all' ? categoryId : null);
          scrollToSection('products-section');
        }}
      />

      {/* Real GPS Geolocation Strip (Hidden cleanly if user declined) */}
      {(userLocation || (geoStatus !== 'denied' && !geoDismissed)) && (
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-4">
          <div className="bg-[#16171B] border border-white/[0.08] rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                  userLocation
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                    : 'bg-[#D92B2B]/15 border-red-500/35 text-red-400'
                }`}
              >
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-bold text-white block truncate">
                  {geoStatus === 'requesting'
                    ? 'جاري تحديد موقعك الجغرافي الحقيقي للتوصيل السريع...'
                    : userLocation?.formattedAddress
                    ? `موقع التوصيل الحالي: ${userLocation.formattedAddress}`
                    : userLocation
                    ? `تم تحديد موقعك (${userLocation.lat.toFixed(4)}, ${userLocation.lng.toFixed(4)})`
                    : geoNotice || 'اسمح بتحديد موقعك الجغرافي لتوصيل أسرع وأدق'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void refreshUserLocation(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#23252C] hover:bg-[#D92B2B] border border-white/10 text-xs font-bold text-white transition-colors cursor-pointer"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                <span>{userLocation ? 'تحديث موقعي GPS' : 'تحديد موقعي الآن'}</span>
              </button>
              {!userLocation && (
                <button
                  type="button"
                  aria-label="إغلاق شريط الموقع"
                  onClick={() => {
                    setGeoDismissed(true);
                    try {
                      sessionStorage.setItem('sultan_geo_dismissed', '1');
                    } catch {}
                  }}
                  className="w-7 h-7 rounded-lg bg-[#23252C] hover:bg-white/10 text-[#BDBDBD] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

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

      {/* 4. FULL MENU / SELECTED CATEGORY WITH RED DIVIDER LINE BESIDE TITLE */}
      <section
        id="products-section"
        className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 flex-grow"
      >
        {/* Active Pickup Mode Banner */}
        <AnimatePresence>
          {orderType === 'pickup' && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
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

        {/* Horizontal Red Divider Line + Title ("المنيو بالكامل" or Active Category) */}
        <div className="flex items-center gap-3.5 sm:gap-5 mb-6 sm:mb-7">
          <div className="flex items-center gap-2.5 shrink-0">
            <h2
              className="text-xl sm:text-2xl font-bold text-white whitespace-nowrap"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {activeCategoryObj ? activeCategoryObj.name : 'المنيو بالكامل'}
            </h2>
            <span className="text-xs font-bold text-[#BDBDBD] tabular-nums">
              ({filteredItems.length} صنف)
            </span>
          </div>

          <div aria-hidden="true" className="h-[2px] flex-1 bg-[#D92B2B] rounded-full" />

          {activeCategoryObj && (
            <button
              type="button"
              onClick={() => setActiveCategory(null)}
              className="shrink-0 px-3 py-1.5 rounded-lg bg-[#23252C] hover:bg-[#D92B2B] border border-white/10 text-xs font-bold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              عرض المنيو بالكامل
            </button>
          )}
        </div>

        {filteredItems.length === 0 ? (
          <div className="w-full bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-10 text-center my-4 flex flex-col items-center">
            <div className="w-14 h-14 rounded-full bg-[#23252C] flex items-center justify-center text-red-400 mb-3">
              <UtensilsCrossed className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-white mb-1">
              لا توجد أصناف في هذا القسم حالياً
            </h3>
            <button
              type="button"
              onClick={() => setActiveCategory(null)}
              className="mt-3 px-5 py-2.5 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-white text-xs font-extrabold transition-colors cursor-pointer"
            >
              عرض المنيو بالكامل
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
              categoryKey={activeCategory || 'full-menu'}
              spinningItemId={spinningItemId}
              onItemClick={handleItemClick}
              onAddToCart={handleAddToCart}
            />
          </PullToRefresh>
        )}
      </section>

      {/* 5. FAVORITES & PICKUP */}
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

      {/* 6. SPECIAL OFFERS (Admin-created valid offers only) */}
      <SpecialOffersSection
        offers={offers}
        categories={categories}
        onApplyOfferCategory={(catId) => {
          setActiveCategory(catId && catId !== 'all' ? catId : null);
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
      <ContactFooterSection
        settings={siteSettings}
        onScrollToSection={scrollToSection}
        onNavigateDelivery={() => navigateToPath('/delivery')}
      />

      {/* Compact Mobile Floating Cart Bar when cart has items */}
      <AnimatePresence>
        {cartItems.length > 0 && !isCartOpen && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="sm:hidden fixed bottom-4 inset-x-4 z-[140]"
          >
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="w-full h-14 px-4 rounded-2xl bg-[#D92B2B] hover:bg-[#EF4444] text-white shadow-[0_14px_32px_rgba(217,43,43,0.35)] border border-red-400/40 flex items-center justify-between cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-black/15 flex items-center justify-center">
                  <ShoppingCart className="w-4 h-4" />
                </div>
                <span className="text-xs font-extrabold">
                  عرض السلة ({cartItemCount} {cartItemCount === 1 ? 'صنف' : 'أصناف'})
                </span>
              </div>
              <span className="text-sm font-extrabold tabular-nums">{cartSubtotal} ج.م</span>
            </button>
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
        isLoggedIn={Boolean(currentUser?.isLoggedIn)}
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
        userLocation={userLocation}
        onUpdateUserLocation={(loc) => setUserLocation(loc)}
        onRequireLogin={() => setIsLoginOpen(true)}
        onPhoneSaved={(savedPhone) =>
          setCurrentUser((prev) => (prev ? { ...prev, phone: savedPhone } : prev))
        }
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
