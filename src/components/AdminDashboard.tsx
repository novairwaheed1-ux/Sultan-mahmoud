import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ShieldCheck,
  Plus,
  Search,
  Edit2,
  Trash2,
  RotateCcw,
  LogOut,
  X,
  Check,
  DollarSign,
  UtensilsCrossed,
  Layers,
  Sparkles,
  TrendingUp,
  AlertTriangle,
  Filter,
  ClipboardList,
  ChefHat,
  Truck,
  CheckCircle2,
  Phone,
  MapPin,
  Radio,
  LayoutDashboard,
  Tag,
  Settings,
  Star,
  Eye,
  EyeOff,
  Store,
  Ban,
  CheckSquare,
  Calendar,
  ArrowRight,
  Upload,
  Image as ImageIcon,
  CreditCard,
  MessageSquare,
  XCircle,
  Mail,
  KeyRound,
  Copy,
  Navigation,
  ExternalLink,
  ArrowUp,
  ArrowDown,
  Flame,
  ArrowLeft,
  Lock,
  Unlock,
  AlertCircle,
} from 'lucide-react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  useApiLoadingStatus,
  useMap,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import type { Category, HeroSlideConfig, MenuItem, Offer, OrderRecord, SiteSettings } from '../types';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_HERO_SLIDES,
  DEFAULT_SITE_SETTINGS,
} from '../data/storeDefaults';
import {
  addMenuItem,
  updateMenuItem,
  deleteMenuItem,
  resetMenuToOriginal,
  ensureMenuSeededInFirestore,
} from '../lib/menuDbService';
import {
  subscribeToAllOrders,
  updateOrderStatusInFirestore,
  updateOrderPaymentStatusInFirestore,
  subscribeToReviews,
  deleteReviewFromFirestore,
  purgeAllReviewsInFirestore,
  getOptionalFirebaseToken,
  type CustomerReview,
} from '../lib/dbService';
import {
  saveCategoryToFirestore,
  deleteCategoryFromFirestore,
  saveOfferToFirestore,
  deleteOfferFromFirestore,
  saveSiteSettingsToFirestore,
  ensureCategoriesAndSettingsSeeded,
} from '../lib/storefrontDbService';
import { updateStoredOrderStatus, updateStoredOrderPaymentStatus } from '../utils/orderStorage';
import {
  logoutAdmin,
  getAdminBearerToken,
  verifySectionPasscode,
  verifyDeliveryMapPasscode,
} from '../utils/adminAuth';
import { matchesArabicSearch } from '../utils/arabicSearch';
import { isOfferCurrentlyValid } from '../utils/pricing';
import { compressBannerImage, FOOD_PRESETS } from '../utils/imageFilter';
import {
  RESTAURANT_DEFAULT_CENTER,
  buildDeliveryPortalUrl,
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsTextQueryUrl,
} from '../utils/geolocation';
import { AdminDishModal } from './AdminDishModal';

type AdminTab =
  | 'overview'
  | 'orders'
  | 'delivery_map'
  | 'menu'
  | 'categories'
  | 'offers'
  | 'reviews'
  | 'settings';

const LOCKED_ADMIN_TABS: ReadonlySet<AdminTab> = new Set([
  'overview',
  'orders',
  'delivery_map',
  'menu',
  'categories',
  'offers',
  'reviews',
  'settings',
]);

const ADMIN_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const ADMIN_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

function AdminMapCenterSync({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  const lastRef = React.useRef('');
  React.useEffect(() => {
    if (!map) return;
    const k = `${lat.toFixed(6)},${lng.toFixed(6)}`;
    if (lastRef.current !== k) {
      lastRef.current = k;
      map.panTo({ lat, lng });
    }
  }, [map, lat, lng]);
  return null;
}

function AdminOrdersMapInner({
  deliveryOrders,
  selectedOrderId,
  onSelectOrder,
}: {
  deliveryOrders: any[];
  selectedOrderId: string | null;
  onSelectOrder: (orderId: string) => void;
}) {
  const status = useApiLoadingStatus();
  const mappedOrders = deliveryOrders.filter(
    (o) => typeof o?.location?.lat === 'number' && typeof o?.location?.lng === 'number'
  );
  const selected = mappedOrders.find((o) => o.id === selectedOrderId) || mappedOrders[0] || null;
  const center = selected
    ? { lat: selected.location.lat, lng: selected.location.lng }
    : RESTAURANT_DEFAULT_CENTER;

  if (
    !ADMIN_MAPS_API_KEY ||
    status === APILoadingStatus.FAILED ||
    status === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div className="w-full h-full bg-[#111113] flex flex-col items-center justify-center p-6 text-center gap-2 border border-white/[0.08] rounded-2xl">
        <MapPin className="w-8 h-8 text-red-400" />
        <p className="text-sm font-bold text-white">
          عرض الإحداثيات وخرائط التوصيل ({mappedOrders.length} طلب بإحداثيات GPS)
        </p>
        <p className="text-xs text-[#BDBDBD]">
          استخدم أزرار "فتح في خرائط جوجل" في البطاقات لفتح أي طلب مباشرة على الخريطة.
        </p>
      </div>
    );
  }

  return (
    <GoogleMap
      mapId="DEMO_MAP_ID"
      internalUsageAttributionIds={ADMIN_ATTRIBUTION_IDS}
      defaultCenter={center}
      defaultZoom={13}
      gestureHandling="greedy"
      streetViewControl={false}
      mapTypeControl={false}
      style={{ width: '100%', height: '100%' }}
    >
      <AdminMapCenterSync lat={center.lat} lng={center.lng} />
      {mappedOrders.map((ord) => {
        const isSelected = selected?.id === ord.id;
        return (
          <AdvancedMarker
            key={ord.id}
            position={{ lat: ord.location.lat, lng: ord.location.lng }}
            title={`طلب ${cleanInvoiceDisplay(ord)} - ${ord.customerName}`}
            onClick={() => onSelectOrder(ord.id)}
          >
            <Pin
              background={isSelected ? '#10B981' : '#D92B2B'}
              borderColor="#FFFFFF"
              glyphColor="#FFFFFF"
              scale={isSelected ? 1.25 : 1.05}
            />
          </AdvancedMarker>
        );
      })}
    </GoogleMap>
  );
}

interface AdminDashboardProps {
  isOpen: boolean;
  menuItems: MenuItem[];
  categories: Category[];
  offers: Offer[];
  settings: SiteSettings;
  onClose: () => void;
  onNavigateDelivery?: () => void;
  onRefreshMenu: () => void;
  embeddedMode?: boolean;
}

const CATEGORY_IMAGE_OPTIONS = [
  { label: 'فراخ شواية (الجديدة)', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp' },
  { label: 'فرايد شيكن وبروستد (الجديدة)', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-5_086a51ee.webp' },
  { label: 'وجبات الشاورما السوري (الجديدة)', url: '/assets/aistudio/Unknown-13_180cecda.webp' },
  { label: 'ساندوتشات الشاورما (الجديدة)', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-3_9a77a2dd.webp' },
  { label: 'فتة الشاورما (الجديدة)', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-4_7d3dc31c.webp' },
  { label: 'المشويات على الفحم (الجديدة)', url: '/assets/aistudio/image_e53b0404640d_dd517d3b.webp' },
  { label: 'ساندوتشات غربي (الجديدة)', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-7_b082290f.webp' },
  { label: 'وجبات غربي (الجديدة)', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-6_726dbe61.webp' },
  { label: 'الكريب (الجديدة)', url: '/assets/aistudio/Unknown-14_70521bd2.webp' },
  { label: 'قنابل السلطان (الجديدة)', url: '/assets/aistudio/Unknown-24_58cf0b45.webp' },
  { label: 'شاورما بالوزن (الجديدة)', url: '/assets/aistudio/Unknown-12_694dfbcf.webp' },
  { label: 'الإضافات والمقبلات (الجديدة)', url: '/assets/aistudio/image_8f1c97db7d36_e6e678c8.webp' },
  { label: 'المشروبات', url: '/dishes/drink_cola.webp' },
  { label: 'بانر عرض البروستد', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-5_086a51ee.webp' },
  { label: 'بانر عرض الفراخ الشواية', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp' },
  { label: 'بانر عرض الكريب', url: '/assets/aistudio/Unknown-14_70521bd2.webp' },
];

function cleanInvoiceDisplay(ord: any): string {
  const raw = String(ord?.numericOrderNumber || ord?.orderNumber || ord?.id || '').trim();
  return raw.replace(/^#?SULTAN-/i, '').replace(/^#/, '');
}

function getOrderTimeMs(ord: any): number {
  if (typeof ord?.clientTimestamp === 'number' && ord.clientTimestamp > 0) {
    return ord.clientTimestamp;
  }
  if (ord?.createdAtIso) {
    const parsed = Date.parse(String(ord.createdAtIso));
    if (!Number.isNaN(parsed)) return parsed;
  }
  if (ord?.createdAt?.seconds) {
    return Number(ord.createdAt.seconds) * 1000;
  }
  if (ord?.createdAt) {
    const parsed = Date.parse(String(ord.createdAt));
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  isOpen,
  menuItems,
  categories,
  offers,
  settings,
  onClose,
  onNavigateDelivery,
  onRefreshMenu,
  embeddedMode = false,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [unlockedSections, setUnlockedSections] = useState<Partial<Record<AdminTab, boolean>>>({});
  const [sectionPasswordInput, setSectionPasswordInput] = useState('');
  const [showSectionPassword, setShowSectionPassword] = useState(false);
  const [sectionUnlockError, setSectionUnlockError] = useState('');
  const [isUnlockingSection, setIsUnlockingSection] = useState(false);
  const [liveOrders, setLiveOrders] = useState<any[]>([]);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [updatingPaymentOrderId, setUpdatingPaymentOrderId] = useState<string | null>(null);
  const [rejectingOrderTarget, setRejectingOrderTarget] = useState<any | null>(null);
  const [rejectionReasonInput, setRejectionReasonInput] = useState('');
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [selectedMapOrderId, setSelectedMapOrderId] = useState<string | null>(null);

  // Reviews states
  const [reviews, setReviews] = useState<CustomerReview[]>([]);
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);
  const [isPurgeReviewsConfirmOpen, setIsPurgeReviewsConfirmOpen] = useState(false);
  const [isPurgingReviews, setIsPurgingReviews] = useState(false);

  // Menu states
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [editingDish, setEditingDish] = useState<MenuItem | null>(null);
  const [isDishModalOpen, setIsDishModalOpen] = useState(false);
  const [deletingDishId, setDeletingDishId] = useState<string | null>(null);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [notification, setNotification] = useState<{
    message: string;
    type: 'success' | 'info' | 'error';
  } | null>(null);

  const [inlinePriceId, setInlinePriceId] = useState<string | null>(null);
  const [inlinePriceVal, setInlinePriceVal] = useState<number>(0);

  const [minPriceFilter, setMinPriceFilter] = useState('');
  const [maxPriceFilter, setMaxPriceFilter] = useState('');
  const [sortBy, setSortBy] = useState<'default' | 'price-asc' | 'price-desc' | 'name' | 'rating'>('default');
  const [sizeFilter, setSizeFilter] = useState<'all' | 'multiple' | 'single'>('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'available' | 'unavailable'>('all');
  const [isAdvancedFilterOpen, setIsAdvancedFilterOpen] = useState(false);

  // Category Form Modal State
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [catForm, setCatForm] = useState<Category>({
    id: '',
    name: '',
    subtitle: '',
    image: '/assets/aistudio/Unknown-13_180cecda.webp',
    icon: '/assets/aistudio/Unknown-13_180cecda.webp',
    sortOrder: 1,
    visible: true,
    discountPercent: 0,
  });
  const [savingCategory, setSavingCategory] = useState(false);

  // Offer Form Modal State
  const [editingOffer, setEditingOffer] = useState<Offer | null>(null);
  const [isOfferModalOpen, setIsOfferModalOpen] = useState(false);
  const [offerForm, setOfferForm] = useState<Offer>({
    id: '',
    title: '',
    description: '',
    discountPercent: 10,
    startDate: '',
    endDate: '',
    active: true,
    targetType: 'all',
    categoryId: null,
    itemIds: [],
    bannerImage: null,
  });
  const [offerItemSearch, setOfferItemSearch] = useState('');
  const [isUploadingOfferImage, setIsUploadingOfferImage] = useState(false);
  const [savingOffer, setSavingOffer] = useState(false);
  const offerImageInputRef = React.useRef<HTMLInputElement>(null);

  // Site Settings Form State
  const [settingsForm, setSettingsForm] = useState<SiteSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [previewReceiptOrder, setPreviewReceiptOrder] = useState<any | null>(null);
  const [activeHeroSlideIdx, setActiveHeroSlideIdx] = useState(0);
  const [isUploadingHeroImage, setIsUploadingHeroImage] = useState(false);
  const [showHeroPresetPicker, setShowHeroPresetPicker] = useState(false);
  const heroFileInputRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSettingsForm({
      ...DEFAULT_SITE_SETTINGS,
      ...settings,
      heroSlides:
        Array.isArray(settings?.heroSlides) && settings.heroSlides.length > 0
          ? settings.heroSlides
          : DEFAULT_HERO_SLIDES,
    });
  }, [settings]);

  useEffect(() => {
    if (!isOpen) return;
    void ensureMenuSeededInFirestore(menuItems);
    void ensureCategoriesAndSettingsSeeded();
    const unsubscribeOrders = subscribeToAllOrders((orders) => {
      setLiveOrders(orders);
    });
    const unsubscribeReviews = subscribeToReviews((list) => {
      setReviews(list);
    });
    return () => {
      unsubscribeOrders();
      unsubscribeReviews();
    };
  }, [isOpen]);

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setNotification({ message, type });
    setTimeout(() => {
      setNotification(null);
    }, 3200);
  };

  const syncPricingToServer = async (
    nextMenu = menuItems,
    nextCategories = categories,
    nextOffers = offers,
    nextSettings = settingsForm
  ): Promise<boolean> => {
    try {
      const token = getAdminBearerToken() || (await getOptionalFirebaseToken());
      if (!token) return false;
      const res = await fetch('/api/admin/pricing-sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          menuItems: nextMenu,
          categories: nextCategories,
          offers: nextOffers,
          settings: nextSettings,
        }),
      });
      return res.ok;
    } catch {
      return false;
    }
  };

  // Category Counts
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: menuItems.length };
    menuItems.forEach((item) => {
      counts[item.category] = (counts[item.category] || 0) + 1;
    });
    return counts;
  }, [menuItems]);

  const sortedCategories = useMemo(
    () =>
      categories
        .filter((c) => c.id !== 'all')
        .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99)),
    [categories]
  );

  // Overview KPI Stats
  const overviewStats = useMemo(() => {
    const validOrders = liveOrders.filter((o) => o.status !== 'cancelled');
    const totalRevenue = validOrders.reduce((sum, o) => sum + (Number(o.grandTotal) || 0), 0);

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayStartMs = todayStart.getTime();
    const todayOrders = liveOrders.filter((o) => getOrderTimeMs(o) >= todayStartMs);
    const todayValidOrders = todayOrders.filter((o) => o.status !== 'cancelled');
    const todayRevenue = todayValidOrders.reduce(
      (sum, o) => sum + (Number(o.grandTotal) || 0),
      0
    );

    const activeOrdersCount = liveOrders.filter(
      (o) => o.status !== 'delivered' && o.status !== 'cancelled'
    ).length;
    const deliveredOrdersCount = liveOrders.filter((o) => o.status === 'delivered').length;
    const validOffersCount = offers.filter((o) => isOfferCurrentlyValid(o)).length;
    const visibleCategoriesCount = sortedCategories.filter((c) => c.visible !== false).length;

    // Top ordered dishes strictly from real non-cancelled orders (un-ordered items display explicit zeros)
    const countsMap = new Map<string, { name: string; count: number; revenue: number }>();
    for (const ord of validOrders) {
      const items = Array.isArray(ord.items) ? ord.items : [];
      for (const it of items) {
        const key = String(it.menuItemId || it.name || '').trim();
        if (!key) continue;
        const qty = Number(it.quantity) || 0;
        const lineRev = (Number(it.price) || 0) * qty;
        const prev = countsMap.get(key) || { name: it.name || 'صنف', count: 0, revenue: 0 };
        countsMap.set(key, {
          name: prev.name,
          count: prev.count + qty,
          revenue: prev.revenue + lineRev,
        });
      }
    }

    const orderedDishes = Array.from(countsMap.values()).sort(
      (a, b) => b.count - a.count || b.revenue - a.revenue
    );

    const zeroFilledDishes = [...orderedDishes];
    if (zeroFilledDishes.length < 5) {
      const seenNames = new Set(zeroFilledDishes.map((d) => d.name));
      for (const item of menuItems) {
        if (zeroFilledDishes.length >= 5) break;
        if (!countsMap.has(item.id) && !seenNames.has(item.name)) {
          zeroFilledDishes.push({ name: item.name, count: 0, revenue: 0 });
          seenNames.add(item.name);
        }
      }
    }

    const topDishes = zeroFilledDishes.slice(0, 5);

    return {
      totalOrders: liveOrders.length,
      validOrdersCount: validOrders.length,
      totalRevenue,
      todayOrdersCount: todayOrders.length,
      todayRevenue,
      activeOrdersCount,
      deliveredOrdersCount,
      validOffersCount,
      visibleCategoriesCount,
      topDishes,
    };
  }, [liveOrders, offers, sortedCategories, menuItems]);

  // Filtered Menu Items
  const filteredItems = useMemo(() => {
    let items = menuItems;

    if (selectedCategory !== 'all') {
      items = items.filter((item) => item.category === selectedCategory);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim();
      const numQ = parseFloat(q);
      items = items.filter((item) => {
        if (
          !isNaN(numQ) &&
          (item.defaultPrice === numQ || item.sizes.some((s) => s.price === numQ))
        ) {
          return true;
        }
        const combinedText = `${item.name} ${item.description || ''} ${item.category} ${item.sizes
          .map((s) => s.name)
          .join(' ')} ${item.id}`;
        return matchesArabicSearch(q, combinedText);
      });
    }

    const minP = parseFloat(minPriceFilter);
    const maxP = parseFloat(maxPriceFilter);
    if (!isNaN(minP) && minP > 0) {
      items = items.filter((item) => item.defaultPrice >= minP);
    }
    if (!isNaN(maxP) && maxP > 0) {
      items = items.filter((item) => item.defaultPrice <= maxP);
    }

    if (sizeFilter === 'multiple') {
      items = items.filter((item) => Array.isArray(item.sizes) && item.sizes.length > 1);
    } else if (sizeFilter === 'single') {
      items = items.filter((item) => !Array.isArray(item.sizes) || item.sizes.length <= 1);
    }

    if (availabilityFilter === 'available') {
      items = items.filter((item) => item.available !== false);
    } else if (availabilityFilter === 'unavailable') {
      items = items.filter((item) => item.available === false);
    }

    const sorted = [...items];
    if (sortBy === 'price-asc') {
      sorted.sort((a, b) => a.defaultPrice - b.defaultPrice);
    } else if (sortBy === 'price-desc') {
      sorted.sort((a, b) => b.defaultPrice - a.defaultPrice);
    } else if (sortBy === 'name') {
      sorted.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    } else if (sortBy === 'rating') {
      sorted.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    }

    return sorted;
  }, [
    menuItems,
    selectedCategory,
    searchQuery,
    minPriceFilter,
    maxPriceFilter,
    sizeFilter,
    availabilityFilter,
    sortBy,
  ]);

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    let list = liveOrders;
    if (orderStatusFilter !== 'all') {
      list = list.filter((o) => (o.status || 'preparing') === orderStatusFilter);
    }
    if (orderSearchQuery.trim()) {
      const q = orderSearchQuery.trim().toLowerCase();
      list = list.filter((o) => {
        const hay = `${o.orderNumber || ''} ${o.numericOrderNumber || ''} ${o.customerName || ''} ${o.userEmail || ''} ${o.phone || ''} ${o.address || ''}`.toLowerCase();
        return hay.includes(q) || matchesArabicSearch(orderSearchQuery.trim(), hay);
      });
    }
    return list;
  }, [liveOrders, orderStatusFilter, orderSearchQuery]);

  if (!isOpen) return null;

  // Menu handlers
  const handleSaveDish = async (dish: MenuItem) => {
    const isEdit = menuItems.some((i) => i.id === dish.id);
    const success = isEdit ? await updateMenuItem(dish) : await addMenuItem(dish);
    const nextMenu = isEdit
      ? menuItems.map((m) => (m.id === dish.id ? dish : m))
      : [dish, ...menuItems];
    const synced = await syncPricingToServer(nextMenu, categories, offers);
    if (success || synced) {
      showToast(
        isEdit
          ? `تم تحديث الصنف "${dish.name}" ونشره لجميع المتصفحات`
          : `تمت إضافة الصنف "${dish.name}" ونشره لجميع المتصفحات`,
        'success'
      );
      onRefreshMenu();
    } else {
      showToast('تعذر حفظ التعديل في قاعدة البيانات', 'error');
    }
  };

  const handleToggleDishAvailability = async (dish: MenuItem) => {
    const nextAvail = dish.available === false;
    const updated: MenuItem = { ...dish, available: nextAvail };
    const ok = await updateMenuItem(updated);
    const nextMenu = menuItems.map((m) => (m.id === dish.id ? updated : m));
    const synced = await syncPricingToServer(nextMenu, categories, offers);
    if (ok || synced) {
      showToast(
        nextAvail ? `تم تفعيل توفر "${dish.name}"` : `تم إيقاف "${dish.name}" مؤقتاً`,
        'info'
      );
      onRefreshMenu();
    }
  };

  const handleToggleDishFeatured = async (dish: MenuItem) => {
    const updated: MenuItem = { ...dish, isFeatured: !dish.isFeatured };
    const ok = await updateMenuItem(updated);
    const nextMenu = menuItems.map((m) => (m.id === dish.id ? updated : m));
    const synced = await syncPricingToServer(nextMenu, categories, offers);
    if (ok || synced) {
      showToast(
        updated.isFeatured
          ? `تم تمييز "${dish.name}" في الواجهة`
          : `تمت إزالة التمييز عن "${dish.name}"`,
        'info'
      );
      onRefreshMenu();
    }
  };

  const handleDeleteDish = async (id: string) => {
    const item = menuItems.find((i) => i.id === id);
    const success = await deleteMenuItem(id);
    const nextMenu = menuItems.filter((m) => m.id !== id);
    const synced = await syncPricingToServer(nextMenu, categories, offers);
    if (success || synced) {
      showToast(`تم حذف الصنف "${item?.name || ''}" وتحديث جميع المتصفحات`, 'info');
      setDeletingDishId(null);
      onRefreshMenu();
    }
  };

  const handleQuickPriceSave = async (item: MenuItem) => {
    if (inlinePriceVal <= 0 || inlinePriceVal === item.defaultPrice) {
      setInlinePriceId(null);
      return;
    }
    const updated: MenuItem = {
      ...item,
      defaultPrice: inlinePriceVal,
      sizes: item.sizes.map((s) => ({
        ...s,
        price: Math.round((s.price / item.defaultPrice) * inlinePriceVal) || inlinePriceVal,
      })),
    };
    await updateMenuItem(updated);
    setInlinePriceId(null);
    const nextMenu = menuItems.map((m) => (m.id === item.id ? updated : m));
    await syncPricingToServer(nextMenu, categories, offers);
    showToast(`تم تعديل سعر "${item.name}" إلى ${inlinePriceVal} ج.م للجميع`, 'success');
    onRefreshMenu();
  };

  const handleResetMenu = async () => {
    const original = await resetMenuToOriginal();
    setIsResetConfirmOpen(false);
    await syncPricingToServer(original, categories, offers);
    showToast('تمت استعادة قائمة أصناف مطعم السلطان محمود الأصلية بالكامل', 'success');
    onRefreshMenu();
  };

  // Category handlers
  const openCreateCategory = () => {
    setEditingCategory(null);
    setCatForm({
      id: '',
      name: '',
      subtitle: '',
      image: '/assets/aistudio/Unknown-13_180cecda.webp',
      icon: '/assets/aistudio/Unknown-13_180cecda.webp',
      sortOrder: sortedCategories.length + 1,
      visible: true,
      discountPercent: 0,
    });
    setIsCategoryModalOpen(true);
  };

  const openEditCategory = (cat: Category) => {
    setEditingCategory(cat);
    setCatForm({
      ...cat,
      subtitle: cat.subtitle || '',
      image: cat.image || '/assets/aistudio/Unknown-13_180cecda.webp',
      sortOrder: cat.sortOrder ?? 1,
      visible: cat.visible !== false,
      discountPercent: cat.discountPercent ?? 0,
    });
    setIsCategoryModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catForm.name.trim()) return;
    setSavingCategory(true);
    try {
      const catId =
        editingCategory?.id ||
        catForm.id.trim() ||
        `cat-${Date.now().toString(36)}`;
      const rawDiscount = Math.max(0, Math.min(90, Math.round(Number(catForm.discountPercent) || 0)));
      const cleanDiscount = rawDiscount === 1 ? 0 : rawDiscount;
      const payload: Category = {
        ...catForm,
        id: catId,
        name: catForm.name.trim(),
        subtitle: (catForm.subtitle || '').trim(),
        sortOrder: Number(catForm.sortOrder || 1),
        visible: catForm.visible !== false,
        discountPercent: cleanDiscount,
      };
      await saveCategoryToFirestore(payload);
      const nextCats = editingCategory
        ? categories.map((c) => (c.id === catId ? payload : c))
        : [...categories, payload];
      await syncPricingToServer(menuItems, nextCats, offers);
      setIsCategoryModalOpen(false);
      showToast(`تم حفظ التصنيف "${payload.name}" ومزامنته مع جميع المتصفحات`, 'success');
    } catch {
      showToast('تعذر حفظ التصنيف في قاعدة البيانات', 'error');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (cat: Category) => {
    try {
      await deleteCategoryFromFirestore(cat.id);
      const nextCats = categories.filter((c) => c.id !== cat.id);
      await syncPricingToServer(menuItems, nextCats, offers);
      showToast(`تم حذف التصنيف "${cat.name}"`, 'info');
    } catch {
      showToast('تعذر حذف التصنيف', 'error');
    }
  };

  const handleSeedDefaultCategories = async () => {
    try {
      await Promise.all(DEFAULT_CATEGORIES.map((c) => saveCategoryToFirestore(c)));
      await syncPricingToServer(menuItems, DEFAULT_CATEGORIES, offers);
      showToast('تمت مزامنة كافة التصنيفات الافتراضية في قاعدة البيانات', 'success');
    } catch {
      showToast('تعذر مزامنة التصنيفات الافتراضية', 'error');
    }
  };

  // Offer handlers
  const openCreateOffer = () => {
    setEditingOffer(null);
    setOfferForm({
      id: '',
      title: '',
      description: '',
      discountPercent: 10,
      startDate: '',
      endDate: '',
      active: true,
      targetType: 'all',
      categoryId: sortedCategories[0]?.id || 'grilled-chicken',
      itemIds: [],
      bannerImage: null,
    });
    setOfferItemSearch('');
    setIsOfferModalOpen(true);
  };

  const openEditOffer = (offer: Offer) => {
    setEditingOffer(offer);
    setOfferForm({
      ...offer,
      categoryId: offer.categoryId || sortedCategories[0]?.id || 'grilled-chicken',
      itemIds: Array.isArray(offer.itemIds) ? offer.itemIds : [],
      bannerImage: offer.bannerImage || null,
    });
    setOfferItemSearch('');
    setIsOfferModalOpen(true);
  };

  const handleOfferBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingOfferImage(true);
    try {
      const compressedDataUrl = await compressBannerImage(file);
      setOfferForm((p) => ({ ...p, bannerImage: compressedDataUrl }));
    } catch {
      showToast('تعذر قراءة أو ضغط صورة العرض المختارة', 'error');
    } finally {
      setIsUploadingOfferImage(false);
      e.target.value = '';
    }
  };

  const handleSaveOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerForm.title.trim()) return;
    setSavingOffer(true);
    try {
      const offerId = editingOffer?.id || `offer-${Date.now().toString(36)}`;
      const rawOfferDiscount = Math.round(Number(offerForm.discountPercent) || 10);
      const cleanOfferDiscount = Math.max(2, Math.min(90, rawOfferDiscount === 1 ? 2 : rawOfferDiscount));
      const payload: Offer = {
        ...offerForm,
        id: offerId,
        title: offerForm.title.trim(),
        description: (offerForm.description || '').trim(),
        discountPercent: cleanOfferDiscount,
        categoryId: offerForm.targetType === 'category' ? offerForm.categoryId || null : null,
        itemIds: offerForm.targetType === 'items' ? offerForm.itemIds || [] : [],
        bannerImage: offerForm.bannerImage ? offerForm.bannerImage.trim() : null,
      };
      await saveOfferToFirestore(payload);
      const nextOffers = editingOffer
        ? offers.map((o) => (o.id === offerId ? payload : o))
        : [...offers, payload];
      await syncPricingToServer(menuItems, categories, nextOffers);
      setIsOfferModalOpen(false);
      showToast(`تم حفظ العرض "${payload.title}" ونشره لجميع المتصفحات`, 'success');
    } catch {
      showToast('تعذر حفظ العرض في قاعدة البيانات', 'error');
    } finally {
      setSavingOffer(false);
    }
  };

  const handleDeleteOffer = async (offer: Offer) => {
    try {
      await deleteOfferFromFirestore(offer.id);
      const nextOffers = offers.filter((o) => o.id !== offer.id);
      await syncPricingToServer(menuItems, categories, nextOffers);
      showToast(`تم حذف العرض "${offer.title}"`, 'info');
    } catch {
      showToast('تعذر حذف العرض', 'error');
    }
  };

  // Site Settings & Hero Slide Editor Handlers
  const heroSlidesList: HeroSlideConfig[] =
    Array.isArray(settingsForm.heroSlides) && settingsForm.heroSlides.length > 0
      ? settingsForm.heroSlides
      : DEFAULT_HERO_SLIDES;
  const safeHeroSlideIdx = Math.min(activeHeroSlideIdx, Math.max(0, heroSlidesList.length - 1));
  const activeHeroSlide = heroSlidesList[safeHeroSlideIdx] || heroSlidesList[0];

  const updateHeroSlide = (index: number, patch: Partial<HeroSlideConfig>) => {
    setSettingsForm((prev) => {
      const baseSlides =
        Array.isArray(prev.heroSlides) && prev.heroSlides.length > 0
          ? prev.heroSlides
          : DEFAULT_HERO_SLIDES;
      const nextSlides = baseSlides.map((sl, i) => (i === index ? { ...sl, ...patch } : sl));
      return {
        ...prev,
        heroImage: nextSlides[0]?.image || prev.heroImage,
        heroSlides: nextSlides,
      };
    });
  };

  const handleHeroImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingHeroImage(true);
    try {
      const compressed = await compressBannerImage(file, 1200, 130000);
      updateHeroSlide(safeHeroSlideIdx, { image: compressed });
      showToast('تم رفع وضغط صورة الهيرو بنجاح — اضغط حفظ لنشرها في الموقع', 'success');
    } catch {
      showToast('تعذر معالجة الصورة المختارة، جرّب صورة أخرى أو رابطاً مباشراً', 'error');
    } finally {
      setIsUploadingHeroImage(false);
      e.target.value = '';
    }
  };

  const handleAddHeroSlide = () => {
    if (heroSlidesList.length >= 5) {
      showToast('الحد الأقصى المتاح هو 5 شرائح في الهيرو الرئيسي', 'info');
      return;
    }
    const newSlide: HeroSlideConfig = {
      id: `hero-slide-${Date.now()}`,
      image: DEFAULT_HERO_SLIDES[heroSlidesList.length % DEFAULT_HERO_SLIDES.length].image,
      badge: 'عرض جديد',
      headline: 'عنوان العرض الجديد في مطعم السلطان محمود السوري',
      subline: 'تجهيز طازج على الفحم وتوصيل سريع في ديروط',
      targetCategoryId: null,
    };
    const nextSlides = [...heroSlidesList, newSlide];
    setSettingsForm((prev) => ({
      ...prev,
      heroSlides: nextSlides,
    }));
    setActiveHeroSlideIdx(nextSlides.length - 1);
    showToast('تمت إضافة شريحة هيرو جديدة، عدّل النص والصورة ثم اضغط حفظ', 'info');
  };

  const handleDeleteHeroSlide = (index: number) => {
    if (heroSlidesList.length <= 1) {
      showToast('يجب الإبقاء على شريحة واحدة على الأقل في الهيرو الرئيسي', 'info');
      return;
    }
    const nextSlides = heroSlidesList.filter((_, i) => i !== index);
    setSettingsForm((prev) => ({
      ...prev,
      heroImage: nextSlides[0]?.image || prev.heroImage,
      heroSlides: nextSlides,
    }));
    setActiveHeroSlideIdx(Math.max(0, Math.min(safeHeroSlideIdx, nextSlides.length - 1)));
  };

  const handleMoveHeroSlide = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= heroSlidesList.length) return;
    const nextSlides = [...heroSlidesList];
    const temp = nextSlides[index];
    nextSlides[index] = nextSlides[targetIdx];
    nextSlides[targetIdx] = temp;
    setSettingsForm((prev) => ({
      ...prev,
      heroImage: nextSlides[0]?.image || prev.heroImage,
      heroSlides: nextSlides,
    }));
    setActiveHeroSlideIdx(targetIdx);
  };

  const handleResetDefaultHeroSlides = () => {
    setSettingsForm((prev) => ({
      ...prev,
      heroImage: DEFAULT_HERO_SLIDES[0].image,
      heroSlides: DEFAULT_HERO_SLIDES,
    }));
    setActiveHeroSlideIdx(0);
    showToast('تمت استعادة شرائح الهيرو الافتراضية — اضغط حفظ لتأكيد التعديل', 'info');
  };

  const saveSettingsNow = async () => {
    setSavingSettings(true);
    try {
      await saveSiteSettingsToFirestore(settingsForm);
      await syncPricingToServer(menuItems, categories, offers, settingsForm);
      showToast('تم حفظ إعدادات وشرائح الهيرو ونشرها لجميع المتصفحات', 'success');
    } catch {
      showToast('تعذر حفظ إعدادات الموقع', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSettingsNow();
  };

  // Payment Verification & Reviews Moderation Handlers
  const handleVerifyOrderPayment = async (
    ord: any,
    nextPaymentStatus: 'paid' | 'rejected',
    reason?: string
  ) => {
    setUpdatingPaymentOrderId(ord.id);
    const cleanReason = (reason || '').trim();
    const nowIso = new Date().toISOString();

    setLiveOrders((prev) =>
      prev.map((item) =>
        item.id === ord.id
          ? {
              ...item,
              paymentStatus: nextPaymentStatus,
              paymentRejectionReason:
                nextPaymentStatus === 'rejected'
                  ? cleanReason || 'لم يتم التحقق من صحة إيصال التحويل، يرجى التواصل مع الإدارة.'
                  : undefined,
              paymentDetails: {
                ...(item.paymentDetails || { type: 'bank_transfer' }),
                status: nextPaymentStatus,
                verifiedAt: nowIso,
                rejectionReason:
                  nextPaymentStatus === 'rejected'
                    ? cleanReason || 'لم يتم التحقق من صحة إيصال التحويل، يرجى التواصل مع الإدارة.'
                    : undefined,
              },
            }
          : item
      )
    );
    updateStoredOrderPaymentStatus(ord.id, nextPaymentStatus, cleanReason);

    const ok = await updateOrderPaymentStatusInFirestore(
      ord.id,
      nextPaymentStatus,
      cleanReason,
      ord,
      ord.paymentDetails
    );
    if (ok) {
      const displayNum = cleanInvoiceDisplay(ord);
      showToast(
        nextPaymentStatus === 'paid'
          ? `تم تأكيد استلام الدفع للطلب ${displayNum}`
          : `تم رفض إيصال الدفع للطلب ${displayNum}`,
        nextPaymentStatus === 'paid' ? 'success' : 'info'
      );
    } else {
      showToast('تعذر تحديث حالة الدفع في قاعدة البيانات', 'error');
    }
    setUpdatingPaymentOrderId(null);
    setRejectingOrderTarget(null);
    setRejectionReasonInput('');
    if (previewReceiptOrder?.id === ord.id) {
      setPreviewReceiptOrder(null);
    }
  };

  const handleDeleteReview = async (review: CustomerReview) => {
    if (!review.id) return;
    setDeletingReviewId(review.id);
    try {
      await deleteReviewFromFirestore(review.id);
      setReviews((prev) => prev.filter((r) => r.id !== review.id));
      showToast(`تم حذف تقييم "${review.customerName}"`, 'info');
    } catch {
      showToast('تعذر حذف التقييم — تأكد من تسجيل الدخول بحساب الإدارة المعتمد', 'error');
    } finally {
      setDeletingReviewId(null);
    }
  };

  const handlePurgeAllReviews = async () => {
    setIsPurgingReviews(true);
    try {
      const res = await purgeAllReviewsInFirestore();
      setReviews([]);
      setIsPurgeReviewsConfirmOpen(false);
      showToast(
        res.deleted > 0
          ? `تم مسح ${res.deleted} تقييم بنجاح من قاعدة البيانات`
          : 'لا توجد تقييمات لحذفها',
        'success'
      );
    } catch {
      showToast('تعذر مسح التقييمات — تأكد من صلاحية حساب الإدارة', 'error');
    } finally {
      setIsPurgingReviews(false);
    }
  };

  const handleSelectTab = (tab: AdminTab) => {
    setActiveTab(tab);
    setSectionPasswordInput('');
    setSectionUnlockError('');
    setShowSectionPassword(false);
  };

  const handleUnlockActiveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPass = sectionPasswordInput.trim();
    if (!trimmedPass) {
      setSectionUnlockError(
        activeTab === 'delivery_map'
          ? 'يرجى إدخال كلمة مرور الدليفري أولاً.'
          : 'يرجى إدخال كلمة مرور القسم أولاً.'
      );
      return;
    }
    setIsUnlockingSection(true);
    setSectionUnlockError('');
    const result =
      activeTab === 'delivery_map'
        ? await verifyDeliveryMapPasscode(trimmedPass)
        : await verifySectionPasscode(trimmedPass);
    setIsUnlockingSection(false);
    if (!result.ok) {
      setSectionUnlockError(result.error || 'كلمة المرور غير صحيحة، حاول مرة أخرى.');
      return;
    }
    setUnlockedSections((prev) => ({ ...prev, [activeTab]: true }));
    setSectionPasswordInput('');
    setShowSectionPassword(false);
    const label = tabsMeta.find((t) => t.id === activeTab)?.label || '';
    showToast(`تم فتح قسم "${label}" بنجاح`, 'success');
  };

  const handleLockSection = (tab: AdminTab) => {
    setUnlockedSections((prev) => ({ ...prev, [tab]: false }));
    setSectionPasswordInput('');
    setSectionUnlockError('');
  };

  const handleLogout = () => {
    setUnlockedSections({});
    setSectionPasswordInput('');
    logoutAdmin();
    onClose();
  };

  const deliveryOrdersList = useMemo(
    () => liveOrders.filter((o) => o.orderType !== 'pickup' && o.status !== 'cancelled'),
    [liveOrders]
  );

  const tabsMeta: { id: AdminTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'overview', label: 'نظرة عامة', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'orders', label: 'الطلبات', icon: <ClipboardList className="w-4 h-4" />, badge: overviewStats.activeOrdersCount },
    { id: 'delivery_map', label: 'مواقع الطلبات', icon: <MapPin className="w-4 h-4" />, badge: deliveryOrdersList.length },
    { id: 'menu', label: 'المنتجات', icon: <UtensilsCrossed className="w-4 h-4" />, badge: menuItems.length },
    { id: 'categories', label: 'التصنيفات', icon: <Layers className="w-4 h-4" />, badge: sortedCategories.length },
    { id: 'offers', label: 'العروض والخصومات', icon: <Tag className="w-4 h-4" />, badge: overviewStats.validOffersCount },
    { id: 'reviews', label: 'تقييمات العملاء', icon: <Star className="w-4 h-4" />, badge: reviews.length },
    { id: 'settings', label: 'محتوى الموقع', icon: <Settings className="w-4 h-4" /> },
  ];

  const isCurrentTabProtected = LOCKED_ADMIN_TABS.has(activeTab);
  const isCurrentTabLocked = isCurrentTabProtected && !unlockedSections[activeTab];
  const activeTabMeta = tabsMeta.find((t) => t.id === activeTab);

  const reviewsAvgRating =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / reviews.length).toFixed(1)
      : '0.0';

  return (
    <div
      className={`${
        embeddedMode ? 'min-h-screen' : 'fixed inset-0 z-[280]'
      } flex flex-col bg-[#111113] text-white overflow-hidden`}
      dir="rtl"
    >
      {/* Toast Notification */}
      <AnimatePresence>
        {notification && (
          <motion.div
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.96 }}
            className={`fixed top-5 left-1/2 -translate-x-1/2 z-[360] px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-2.5 text-xs font-bold border backdrop-blur-xl ${
              notification.type === 'success'
                ? 'bg-emerald-950/95 text-emerald-200 border-emerald-500/50'
                : notification.type === 'error'
                ? 'bg-red-950/95 text-red-200 border-red-500/50'
                : 'bg-[#1B1C20] text-white border-white/[0.15]'
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0 text-red-400" />
            <span>{notification.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Header */}
      <header className="shrink-0 bg-[#16171B] border-b border-white/[0.08] px-4 sm:px-6 py-3.5 flex items-center justify-between z-20">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#D92B2B]/15 text-red-400 border border-red-500/35 flex items-center justify-center">
            <ShieldCheck className="w-5.5 h-5.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1
                className="text-base sm:text-lg font-bold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                لوحة إدارة مطعم السلطان محمود
              </h1>
              <span className="hidden sm:inline-flex text-[10px] font-bold bg-[#D92B2B]/20 text-red-300 border border-red-500/35 px-2.5 py-0.5 rounded-md">
                تحكم مباشر
              </span>
            </div>
            <p className="text-[11px] text-[#BDBDBD] hidden sm:block">
              إدارة الطلبات والتحويلات والمنيو والتصنيفات والعروض والتقييمات
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!unlockedSections.menu) {
                handleSelectTab('menu');
                showToast('أدخل كلمة مرور قسم المنتجات أولاً لإضافة صنف جديد', 'info');
                return;
              }
              setEditingDish(null);
              setIsDishModalOpen(true);
            }}
            className="flex items-center gap-1.5 bg-[#D92B2B] hover:bg-[#EF4444] text-white font-extrabold text-xs px-3.5 py-2 rounded-xl transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">صنف جديد</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="p-2 rounded-xl bg-[#23252C] hover:bg-red-500/15 border border-white/[0.08] text-[#BDBDBD] hover:text-red-300 transition-colors cursor-pointer"
            title="تسجيل الخروج من الإدارة"
          >
            <LogOut className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 rounded-xl bg-[#23252C] hover:bg-[#2E313A] border border-white/[0.08] text-xs font-bold text-white flex items-center gap-1.5 transition-colors cursor-pointer"
            title="العودة للموقع"
          >
            <ArrowRight className="w-4 h-4" />
            <span className="hidden sm:inline">المتجر</span>
          </button>
        </div>
      </header>

      {/* Main Layout: Sidebar + Content */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* Desktop Sidebar / Mobile Tab Bar */}
        <aside className="shrink-0 bg-[#16171B] border-b lg:border-b-0 lg:border-l border-white/[0.08] lg:w-64 p-2.5 sm:p-3 flex lg:flex-col gap-1.5 overflow-x-auto no-scrollbar">
          {tabsMeta.map((tab) => {
            const active = activeTab === tab.id;
            const requiresPass = LOCKED_ADMIN_TABS.has(tab.id);
            const isTabUnlocked = Boolean(unlockedSections[tab.id]);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer border ${
                  active
                    ? 'bg-[#D92B2B] text-white border-red-400/50'
                    : 'bg-transparent hover:bg-[#23252C] text-[#BDBDBD] hover:text-white border-transparent'
                }`}
              >
                <span className="flex items-center gap-2">
                  {tab.icon}
                  <span>{tab.label}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  {requiresPass && (
                    isTabUnlocked ? (
                      <Unlock
                        className={`w-3.5 h-3.5 ${active ? 'text-emerald-200' : 'text-emerald-400'}`}
                      />
                    ) : (
                      <Lock
                        className={`w-3.5 h-3.5 ${active ? 'text-white/90' : 'text-[#8E8E8E]'}`}
                      />
                    )
                  )}
                  {typeof tab.badge === 'number' && (
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md tabular-nums ${
                        active ? 'bg-black/25 text-white' : 'bg-[#23252C] text-[#BDBDBD]'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </aside>

        {/* Scrollable Workspace */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* Per-Section Password Gate UI */}
          {isCurrentTabLocked ? (
            <div className="min-h-[60vh] flex items-center justify-center py-6">
              <form
                onSubmit={handleUnlockActiveSection}
                className="w-full max-w-md bg-[#16171B] border border-white/[0.1] rounded-3xl p-6 sm:p-7 shadow-[0_24px_60px_rgba(0,0,0,0.65)] space-y-5 relative overflow-hidden"
              >
                <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-[#D92B2B] to-transparent" />

                <div className="flex flex-col items-center text-center space-y-2.5">
                  <div className="w-14 h-14 rounded-2xl bg-[#D92B2B]/15 border border-red-500/35 flex items-center justify-center text-red-400">
                    <Lock className="w-7 h-7" />
                  </div>
                  <h2 className="text-lg font-extrabold text-white">
                    قسم "{activeTabMeta?.label}" مقفل بكلمة مرور
                  </h2>
                  <p className="text-xs text-[#BDBDBD] leading-relaxed max-w-xs">
                    {activeTab === 'delivery_map'
                      ? 'أدخل كلمة مرور الدليفري لفتح قسم مواقع الطلبات ومتابعة خرائط التوصيل.'
                      : `أدخل كلمة مرور الإدارة لفتح قسم ${activeTabMeta?.label} والوصول إلى بياناته وتعديلاته.`}
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5 mr-1">
                      {activeTab === 'delivery_map' ? 'كلمة مرور الدليفري' : 'كلمة مرور القسم'}
                    </label>
                    <div className="relative flex items-center">
                      <div className="absolute right-3 text-red-400 pointer-events-none">
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <input
                        type={showSectionPassword ? 'text' : 'password'}
                        inputMode="numeric"
                        autoFocus
                        dir="ltr"
                        value={sectionPasswordInput}
                        onChange={(e) => {
                          setSectionPasswordInput(e.target.value);
                          if (sectionUnlockError) setSectionUnlockError('');
                        }}
                        placeholder={
                          activeTab === 'delivery_map'
                            ? 'أدخل كلمة مرور الدليفري...'
                            : 'أدخل كلمة مرور الإدارة...'
                        }
                        className="w-full bg-[#111113] border border-white/[0.12] focus:border-[#D92B2B] focus:ring-2 focus:ring-red-500/20 text-white placeholder-[#707070] rounded-xl pr-10 pl-11 py-3 text-sm font-mono font-bold text-center tracking-widest outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSectionPassword((prev) => !prev)}
                        aria-label={showSectionPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                        className="absolute left-3 text-[#8E8E8E] hover:text-white p-1 cursor-pointer"
                      >
                        {showSectionPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {sectionUnlockError && (
                    <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs font-bold">
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                      <span>{sectionUnlockError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isUnlockingSection}
                    className="w-full h-11 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] disabled:opacity-60 text-white font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Unlock className="w-4 h-4" />
                    <span>{isUnlockingSection ? 'جاري التحقق...' : `فتح قسم ${activeTabMeta?.label}`}</span>
                  </button>
                </div>

                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px]">
                  {activeTab !== 'delivery_map' ? (
                    <button
                      type="button"
                      onClick={() => handleSelectTab('delivery_map')}
                      className="text-emerald-400 hover:underline font-bold cursor-pointer"
                    >
                      الانتقال لمواقع الطلبات (بكلمة مرور الدليفري)
                    </button>
                  ) : (
                    <span className="text-[#9E9E9E] font-medium">
                      مخصص للدليفري عبر كلمة مرور التوصيل الخاصة
                    </span>
                  )}
                  <span className="text-[#8E8E8E] font-semibold">جميع الأقسام محمية</span>
                </div>
              </form>
            </div>
          ) : (
            <>
              {isCurrentTabProtected && (
                <div className="max-w-6xl flex flex-wrap items-center justify-between gap-2 bg-[#16171B] border border-emerald-500/25 rounded-2xl px-4 py-2.5 text-xs">
                  <div className="flex items-center gap-2 text-emerald-300 font-bold">
                    <Unlock className="w-4 h-4 shrink-0" />
                    <span>تم فتح قسم "{activeTabMeta?.label}" بنجاح</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleLockSection(activeTab)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#23252C] hover:bg-[#D92B2B] text-[#E0E0E0] hover:text-white border border-white/10 text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      <Lock className="w-3 h-3" />
                      <span>قفل هذا القسم</span>
                    </button>
                  </div>
                </div>
              )}

          {/* ================= TAB 1: OVERVIEW ================= */}
          {activeTab === 'overview' && (
            <div className="space-y-6 max-w-6xl">
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                <div className="bg-[#1B1C20] border border-[#D92B2B]/35 rounded-2xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-[#BDBDBD] text-xs">
                    <span>طلبات اليوم</span>
                    <Calendar className="w-4 h-4 text-red-400" />
                  </div>
                  <p className="text-2xl font-bold text-white tabular-nums">
                    {overviewStats.todayOrdersCount}
                  </p>
                  <p className="text-[11px] text-[#8E8E8E]">
                    نشط الآن: {overviewStats.activeOrdersCount} طلب
                  </p>
                </div>

                <div className="bg-[#1B1C20] border border-emerald-500/30 rounded-2xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-[#BDBDBD] text-xs">
                    <span>أرباح اليوم</span>
                    <DollarSign className="w-4 h-4 text-emerald-400" />
                  </div>
                  <p className="text-2xl font-bold text-emerald-400 tabular-nums">
                    {overviewStats.todayRevenue.toLocaleString()} ج.م
                  </p>
                  <p className="text-[11px] text-[#8E8E8E]">
                    إيرادات الطلبات المسجلة اليوم
                  </p>
                </div>

                <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-[#BDBDBD] text-xs">
                    <span>إجمالي الطلبات</span>
                    <ClipboardList className="w-4 h-4 text-red-400" />
                  </div>
                  <p className="text-2xl font-bold text-white tabular-nums">
                    {overviewStats.totalOrders}
                  </p>
                  <p className="text-[11px] text-[#8E8E8E]">
                    مكتمل: {overviewStats.deliveredOrdersCount} طلب
                  </p>
                </div>

                <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-[#BDBDBD] text-xs">
                    <span>إجمالي المبيعات</span>
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                  </div>
                  <p className="text-2xl font-bold text-emerald-400 tabular-nums">
                    {overviewStats.totalRevenue.toLocaleString()} ج.م
                  </p>
                  <p className="text-[11px] text-[#8E8E8E]">
                    كافة الطلبات المعتمدة
                  </p>
                </div>

                <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-[#BDBDBD] text-xs">
                    <span>الأصناف والأقسام</span>
                    <UtensilsCrossed className="w-4 h-4 text-red-400" />
                  </div>
                  <p className="text-2xl font-bold text-white tabular-nums">
                    {menuItems.length} صنف
                  </p>
                  <p className="text-[11px] text-[#8E8E8E]">
                    في {overviewStats.visibleCategoriesCount} قسم ظاهر
                  </p>
                </div>

                <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-[#BDBDBD] text-xs">
                    <span>العروض السارية</span>
                    <Tag className="w-4 h-4 text-red-400" />
                  </div>
                  <p className="text-2xl font-bold text-white tabular-nums">
                    {overviewStats.validOffersCount}
                  </p>
                  <p className="text-[11px] text-[#8E8E8E]">
                    من إجمالي {offers.length} عرض مسجل
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Top Dishes (Strict real order counts & explicit zeros when un-ordered) */}
                <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-white flex items-center gap-2">
                        <TrendingUp className="w-4 h-4 text-red-400" />
                        <span>أكثر الأصناف طلباً</span>
                      </h2>
                      <p className="text-[11px] text-[#8E8E8E] mt-0.5">
                        إجمالي المبيعات: <strong className="text-emerald-400">{overviewStats.totalRevenue.toLocaleString()} ج.م</strong> ({overviewStats.validOrdersCount} طلب فعلي)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSelectTab('menu')}
                      className="text-xs text-red-400 hover:underline cursor-pointer shrink-0"
                    >
                      عرض المنيو
                    </button>
                  </div>

                  {overviewStats.validOrdersCount === 0 && (
                    <div className="px-3.5 py-2 rounded-xl bg-[#16171B] border border-white/[0.06] text-[11px] text-[#BDBDBD] flex items-center justify-between">
                      <span>الطلبات المسجلة: 0</span>
                      <span className="font-bold text-white">المبيعات: 0 ج.م</span>
                    </div>
                  )}

                  {overviewStats.topDishes.length === 0 ? (
                    <div className="text-xs text-[#8E8E8E] py-6 text-center space-y-1">
                      <p className="font-bold text-white">0 طلب • المبيعات 0 ج.م</p>
                      <p>لا توجد طلبات مسجلة حتى الآن</p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {overviewStats.topDishes.map((d, idx) => (
                        <div
                          key={d.name}
                          className="flex items-center justify-between bg-[#23252C] border border-white/[0.06] rounded-xl px-3.5 py-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-6 h-6 rounded-lg bg-[#D92B2B]/20 text-red-300 text-xs font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <span className="text-xs font-bold text-white truncate">{d.name}</span>
                          </div>
                          <div className="flex items-center gap-3 text-xs shrink-0 tabular-nums">
                            <span className={d.count === 0 ? 'text-[#8E8E8E]' : 'text-[#BDBDBD]'}>
                              {d.count} طلب
                            </span>
                            <span className={`font-bold ${d.revenue === 0 ? 'text-[#8E8E8E]' : 'text-emerald-400'}`}>
                              {d.revenue} ج.م
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Latest Live Orders */}
                <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <Radio className="w-4 h-4 text-emerald-400" />
                      <span>أحدث الطلبات المباشرة</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => handleSelectTab('orders')}
                      className="text-xs text-red-400 hover:underline cursor-pointer"
                    >
                      إدارة جميع الطلبات
                    </button>
                  </div>

                  {liveOrders.length === 0 ? (
                    <p className="text-xs text-[#8E8E8E] py-6 text-center">
                      لا توجد طلبات مسجلة حتى الآن
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {liveOrders.slice(0, 5).map((ord) => (
                        <div
                          key={ord.id}
                          className="flex items-center justify-between bg-[#23252C] border border-white/[0.06] rounded-xl px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-red-400 font-mono">
                                {cleanInvoiceDisplay(ord)}
                              </span>
                              <span className="text-xs font-bold text-white truncate">
                                {ord.customerName}
                              </span>
                            </div>
                            <span className="text-[11px] text-[#8E8E8E]">
                              {ord.orderType === 'pickup' ? 'استلام من المطعم' : 'توصيل'} •{' '}
                              {ord.itemsCount || ord.items?.length || 1} أصناف
                            </span>
                          </div>
                          <span className="text-xs font-bold text-emerald-400 shrink-0">
                            {ord.grandTotal} ج.م
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB 2: ORDERS ================= */}
          {activeTab === 'orders' && (
            <div className="space-y-4 max-w-6xl">
              {/* Daily Profit & Orders Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-[#1B1C20] border border-[#D92B2B]/35 rounded-2xl p-3.5">
                  <span className="text-[11px] text-[#BDBDBD] block">طلبات اليوم</span>
                  <span className="text-xl font-bold text-white tabular-nums mt-0.5 block">
                    {overviewStats.todayOrdersCount} طلب
                  </span>
                </div>
                <div className="bg-[#1B1C20] border border-emerald-500/30 rounded-2xl p-3.5">
                  <span className="text-[11px] text-[#BDBDBD] block">أرباح اليوم</span>
                  <span className="text-xl font-bold text-emerald-400 tabular-nums mt-0.5 block">
                    {overviewStats.todayRevenue.toLocaleString()} ج.م
                  </span>
                </div>
                <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-3.5">
                  <span className="text-[11px] text-[#BDBDBD] block">الطلبات النشطة</span>
                  <span className="text-xl font-bold text-red-400 tabular-nums mt-0.5 block">
                    {overviewStats.activeOrdersCount} طلب
                  </span>
                </div>
                <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-3.5">
                  <span className="text-[11px] text-[#BDBDBD] block">إجمالي المبيعات</span>
                  <span className="text-xl font-bold text-emerald-400 tabular-nums mt-0.5 block">
                    {overviewStats.totalRevenue.toLocaleString()} ج.م
                  </span>
                </div>
              </div>

              <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
                      <Radio className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-white">متابعة وتحديث الطلبات مباشرة</h2>
                      <p className="text-[11px] text-[#BDBDBD]">
                        كل تحديث في حالة الطلب أو الدفع ينعكس لحظياً لدى العميل في شريط المتابعة
                      </p>
                    </div>
                  </div>

                  <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 text-[#8E8E8E] absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={orderSearchQuery}
                      onChange={(e) => setOrderSearchQuery(e.target.value)}
                      placeholder="ابحث برقم الطلب أو البريد أو الهاتف أو الاسم..."
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl pr-9 pl-3 py-2 text-xs text-white placeholder-[#707070] outline-none"
                    />
                  </div>
                </div>

                {/* Status Filter Row */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06] text-xs">
                  {[
                    { id: 'all', label: `كل الطلبات (${liveOrders.length})` },
                    { id: 'received', label: 'تم الاستلام' },
                    { id: 'preparing', label: 'جاري التحضير' },
                    { id: 'on_the_way', label: 'في الطريق' },
                    { id: 'delivered', label: 'تم التوصيل' },
                    { id: 'cancelled', label: 'ملغي' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setOrderStatusFilter(st.id)}
                      className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                        orderStatusFilter === st.id
                          ? 'bg-[#D92B2B] text-white'
                          : 'bg-[#23252C] hover:bg-[#2E313A] text-[#BDBDBD]'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="text-center py-16 bg-[#1B1C20] rounded-2xl border border-white/[0.08]">
                  <ClipboardList className="w-11 h-11 text-[#606060] mx-auto mb-3" />
                  <h3 className="text-sm font-bold text-white">لا توجد طلبات مطابقة</h3>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {filteredOrders.map((ord) => {
                    const status: OrderRecord['status'] =
                      ord.status === 'received' ||
                      ord.status === 'preparing' ||
                      ord.status === 'on_the_way' ||
                      ord.status === 'delivered' ||
                      ord.status === 'cancelled'
                        ? ord.status
                        : 'preparing';
                    const isUpdating = updatingOrderId === ord.id;
                    const isUpdatingPayment = updatingPaymentOrderId === ord.id;
                    const proofImage: string | undefined = ord.paymentDetails?.proofImage;
                    const transferRef: string | undefined = ord.paymentDetails?.transferReference;
                    const paymentStatus = ord.paymentStatus || ord.paymentDetails?.status;
                    const rejectionReason: string | undefined =
                      ord.paymentRejectionReason || ord.paymentDetails?.rejectionReason;
                    const isBankTransfer =
                      ord.paymentDetails?.type === 'bank_transfer' ||
                      Boolean(proofImage) ||
                      paymentStatus === 'pending_verification' ||
                      paymentStatus === 'paid' ||
                      paymentStatus === 'rejected';

                    const handleStatusChange = async (newStatus: OrderRecord['status']) => {
                      setUpdatingOrderId(ord.id);
                      const ok = await updateOrderStatusInFirestore(
                        ord.id,
                        newStatus,
                        ord,
                        ord.statusHistory
                      );
                      if (ok) {
                        updateStoredOrderStatus(ord.id, newStatus);
                        showToast(`تم تحديث حالة الطلب إلى "${newStatus}"`, 'success');
                      } else {
                        showToast('تعذر تحديث حالة الطلب', 'error');
                      }
                      setUpdatingOrderId(null);
                    };

                    return (
                      <div
                        key={ord.id}
                        className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-red-400 font-mono">
                                {cleanInvoiceDisplay(ord)}
                              </span>
                              {ord.deliveryCode && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(String(ord.deliveryCode));
                                    showToast(`تم نسخ شفرة التوصيل: ${ord.deliveryCode}`, 'success');
                                  }}
                                  className="inline-flex items-center gap-1 text-[10.5px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-[#D92B2B]/15 text-red-200 border border-red-500/35 hover:bg-[#D92B2B] hover:text-white transition-colors cursor-pointer"
                                  title="اضغط لنسخ شفرة الدليفري"
                                >
                                  <KeyRound className="w-3 h-3" />
                                  <span dir="ltr">{ord.deliveryCode}</span>
                                </button>
                              )}
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#23252C] text-[#E0E0E0] border border-white/[0.08]">
                                {ord.orderType === 'pickup' ? 'استلام من المطعم' : 'توصيل'}
                              </span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#23252C] text-emerald-300 border border-white/[0.08]">
                                {ord.paymentMethod}
                              </span>
                              {paymentStatus === 'paid' && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                                  تم تأكيد الدفع ✓
                                </span>
                              )}
                              {paymentStatus === 'rejected' && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-red-500/20 text-red-300 border border-red-500/40">
                                  تم رفض الإيصال
                                </span>
                              )}
                              {paymentStatus === 'pending_verification' && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#D92B2B]/20 text-red-300 border border-red-500/35">
                                  بانتظار مراجعة الإيصال
                                </span>
                              )}
                            </div>
                            <h4 className="text-sm font-bold text-white mt-1.5">
                              {ord.customerName}
                            </h4>
                            {ord.formattedDate && (
                              <span className="text-[11px] text-[#8E8E8E]">{ord.formattedDate}</span>
                            )}
                          </div>
                          <div className="text-left shrink-0">
                            <span className="text-base font-bold text-emerald-400 block">
                              {ord.grandTotal} ج.م
                            </span>
                            {Number(ord.discountTotal || 0) > 0 && (
                              <span className="text-[10px] text-red-400 block">
                                خصم: -{ord.discountTotal} ج.م
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#E0E0E0] bg-[#16171B] p-3 rounded-xl border border-white/[0.06]">
                          <div className="flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-red-400 shrink-0" />
                            <span dir="ltr" className="font-mono">{ord.phone}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {ord.orderType === 'pickup' ? (
                              <Store className="w-3.5 h-3.5 text-red-400 shrink-0" />
                            ) : (
                              <MapPin className="w-3.5 h-3.5 text-red-400 shrink-0" />
                            )}
                            <span className="truncate">
                              {ord.address}
                              {ord.floorApartment && ord.floorApartment !== '***'
                                ? ` (${ord.floorApartment})`
                                : ''}
                            </span>
                          </div>
                          {ord.userEmail && (
                            <div className="sm:col-span-2 flex items-center gap-1.5 pt-1 border-t border-white/[0.05] text-[#BDBDBD]">
                              <Mail className="w-3.5 h-3.5 text-red-400 shrink-0" />
                              <span dir="ltr" className="font-mono text-[11px] truncate">
                                {ord.userEmail}
                              </span>
                            </div>
                          )}
                          {ord.orderType !== 'pickup' && (
                            <div className="sm:col-span-2 flex flex-wrap items-center gap-2 pt-1.5 border-t border-white/[0.05]">
                              <a
                                href={
                                  typeof ord.location?.lat === 'number' &&
                                  typeof ord.location?.lng === 'number'
                                    ? buildGoogleMapsDirectionsUrl(
                                        ord.location.lat,
                                        ord.location.lng
                                      )
                                    : buildGoogleMapsTextQueryUrl(ord.address || 'ديروط أسيوط')
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#D92B2B]/15 hover:bg-[#D92B2B] text-red-200 hover:text-white border border-red-500/35 text-[11px] font-bold transition-colors"
                              >
                                <Navigation className="w-3 h-3" />
                                <span>
                                  {typeof ord.location?.lat === 'number'
                                    ? 'فتح موقع GPS في خرائط جوجل'
                                    : 'بحث بالعنوان في خرائط جوجل'}
                                </span>
                              </a>
                              {ord.deliveryCode && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const link = buildDeliveryPortalUrl(
                                      cleanInvoiceDisplay(ord),
                                      ord.deliveryCode
                                    );
                                    navigator.clipboard.writeText(link);
                                    showToast(
                                      'تم نسخ رابط وكود المندوب المباشر لإرساله للدليفري',
                                      'success'
                                    );
                                  }}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#23252C] hover:bg-[#2E313A] text-white border border-white/10 text-[11px] font-bold transition-colors cursor-pointer"
                                >
                                  <Copy className="w-3 h-3 text-emerald-400" />
                                  <span>نسخ رابط الدليفري</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {ord.notes && (
                          <p className="text-xs text-red-200 bg-red-500/10 border border-red-500/25 rounded-xl px-3 py-2">
                            ملاحظات: {ord.notes}
                          </p>
                        )}

                        {/* Bank Transfer Proof & Payment Verification Controls */}
                        {isBankTransfer && (
                          <div className="bg-[#16171B] border border-red-500/30 rounded-xl p-3 space-y-2.5">
                            {proofImage ? (
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewReceiptOrder(ord)}
                                    className="w-14 h-14 rounded-lg overflow-hidden border border-white/15 bg-black shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
                                    title="تكبير صورة إيصال التحويل"
                                  >
                                    <img
                                      src={proofImage}
                                      alt="إيصال التحويل"
                                      className="w-full h-full object-cover"
                                    />
                                  </button>
                                  <div className="min-w-0">
                                    <span className="text-[11px] font-bold text-red-300 block">
                                      صورة إيصال التحويل المرفقة
                                    </span>
                                    {transferRef && (
                                      <span className="text-[11px] text-[#E5E5E5] font-mono block truncate" dir="ltr">
                                        رقم المحفظة / التحويل: {transferRef}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setPreviewReceiptOrder(ord)}
                                  className="px-3 py-1.5 rounded-lg bg-[#D92B2B]/15 hover:bg-[#D92B2B] text-red-300 hover:text-white border border-red-500/35 text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                                >
                                  معاينة الإيصال
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 text-[11px] text-[#BDBDBD]">
                                <CreditCard className="w-4 h-4 text-red-400 shrink-0" />
                                <span>
                                  فيزا / محفظة إلكترونية{' '}
                                  {transferRef ? `(رقم المحفظة / التحويل: ${transferRef})` : ''}
                                </span>
                              </div>
                            )}

                            {paymentStatus === 'rejected' && rejectionReason && (
                              <div className="text-[11px] text-red-300 bg-red-950/40 border border-red-500/30 rounded-lg px-2.5 py-1.5">
                                سبب الرفض: {rejectionReason}
                              </div>
                            )}

                            <div className="flex items-center gap-2 pt-1 border-t border-white/[0.06]">
                              <button
                                type="button"
                                disabled={isUpdatingPayment || paymentStatus === 'paid'}
                                onClick={() => handleVerifyOrderPayment(ord, 'paid')}
                                className={`flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border ${
                                  paymentStatus === 'paid'
                                    ? 'bg-emerald-600/25 border-emerald-500/40 text-emerald-300 cursor-default'
                                    : 'bg-emerald-600 hover:bg-emerald-700 border-emerald-400/40 text-white'
                                }`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{paymentStatus === 'paid' ? 'تم تأكيد الدفع' : 'تأكيد الدفع'}</span>
                              </button>

                              <button
                                type="button"
                                disabled={isUpdatingPayment}
                                onClick={() => {
                                  setRejectingOrderTarget(ord);
                                  setRejectionReasonInput(rejectionReason || '');
                                }}
                                className="flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border bg-[#23252C] hover:bg-red-950/60 border-red-500/35 text-red-300 hover:text-white"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>{paymentStatus === 'rejected' ? 'تعديل سبب الرفض' : 'رفض الإيصال'}</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {Array.isArray(ord.items) && ord.items.length > 0 && (
                          <div className="text-xs text-[#BDBDBD] space-y-1.5 max-h-28 overflow-y-auto px-1">
                            {ord.items.map((it: any, idx: number) => (
                              <div key={idx} className="flex justify-between gap-2">
                                <span>
                                  {it.quantity}× {it.name}{' '}
                                  {it.sizeName ? `(${it.sizeName})` : ''}
                                  {Array.isArray(it.toppings) && it.toppings.length > 0
                                    ? ` + ${it.toppings.join('، ')}`
                                    : ''}
                                </span>
                                <span className="text-white font-bold shrink-0">
                                  {(Number(it.price) || 0) * (Number(it.quantity) || 1)} ج.م
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="pt-2.5 border-t border-white/[0.08] grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                          {[
                            { id: 'received' as const, label: 'استلام', icon: <CheckSquare className="w-3.5 h-3.5" /> },
                            { id: 'preparing' as const, label: 'تحضير', icon: <ChefHat className="w-3.5 h-3.5" /> },
                            { id: 'on_the_way' as const, label: 'في الطريق', icon: <Truck className="w-3.5 h-3.5" /> },
                            { id: 'delivered' as const, label: 'تم التسليم', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
                            { id: 'cancelled' as const, label: 'إلغاء', icon: <Ban className="w-3.5 h-3.5" /> },
                          ].map((btn) => {
                            const active = status === btn.id;
                            return (
                              <button
                                key={btn.id}
                                type="button"
                                disabled={isUpdating}
                                onClick={() => handleStatusChange(btn.id)}
                                className={`py-2 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer border ${
                                  active
                                    ? btn.id === 'cancelled'
                                      ? 'bg-neutral-800 text-red-200 border-red-500/45'
                                      : btn.id === 'delivered'
                                      ? 'bg-emerald-600 text-white border-emerald-400'
                                      : 'bg-[#D92B2B] text-white border-red-400/60'
                                    : 'bg-[#23252C] text-[#BDBDBD] border-white/[0.06] hover:bg-[#2E313A] hover:text-white'
                                }`}
                              >
                                {btn.icon}
                                <span>{btn.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 2.5: DELIVERY LOCATIONS & MAP ================= */}
          {activeTab === 'delivery_map' && (
            <div className="space-y-4 max-w-6xl">
              <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#D92B2B]/15 text-red-400 border border-red-500/35 flex items-center justify-center">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white">
                      خريطة مواقع الطلبات وأكواد الدليفري المباشرة
                    </h2>
                    <p className="text-[11px] text-[#BDBDBD]">
                      اضغط على أي دبوس على الخريطة أو استخدم الشفرة السرية لفتح الموقع للمندوب فوراً
                    </p>
                  </div>
                </div>

                {onNavigateDelivery && (
                  <button
                    type="button"
                    onClick={onNavigateDelivery}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-white text-xs font-extrabold transition-colors cursor-pointer"
                  >
                    <Truck className="w-4 h-4" />
                    <span>فتح بوابة مناديب الدليفري</span>
                  </button>
                )}
              </div>

              {/* Interactive Multi-Pin Overview Map */}
              <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-3">
                <div className="w-full h-64 sm:h-80 rounded-xl overflow-hidden bg-[#111113] border border-white/10">
                  <APIProvider
                    apiKey={ADMIN_MAPS_API_KEY}
                    language="ar"
                    region="EG"
                    libraries={['marker']}
                  >
                    <AdminOrdersMapInner
                      deliveryOrders={deliveryOrdersList}
                      selectedOrderId={selectedMapOrderId}
                      onSelectOrder={setSelectedMapOrderId}
                    />
                  </APIProvider>
                </div>
              </div>

              {deliveryOrdersList.length === 0 ? (
                <div className="text-center py-12 bg-[#1B1C20] rounded-2xl border border-white/[0.08]">
                  <MapPin className="w-10 h-10 text-[#606060] mx-auto mb-2" />
                  <p className="text-sm font-bold text-white">لا توجد طلبات توصيل حالياً</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {deliveryOrdersList.map((ord) => {
                    const invNum = cleanInvoiceDisplay(ord);
                    const hasGps =
                      typeof ord?.location?.lat === 'number' &&
                      typeof ord?.location?.lng === 'number';
                    const mapsHref = hasGps
                      ? buildGoogleMapsDirectionsUrl(ord.location.lat, ord.location.lng)
                      : buildGoogleMapsTextQueryUrl(ord.address || 'ديروط أسيوط');
                    const isFocused = selectedMapOrderId === ord.id;

                    return (
                      <div
                        key={ord.id}
                        onClick={() => hasGps && setSelectedMapOrderId(ord.id)}
                        className={`bg-[#1B1C20] border rounded-2xl p-4 space-y-3 transition-colors ${
                          isFocused
                            ? 'border-emerald-500/60'
                            : 'border-white/[0.08] hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-extrabold text-red-400 font-mono">
                                {invNum}
                              </span>
                              {ord.deliveryCode && (
                                <span
                                  dir="ltr"
                                  className="inline-flex items-center gap-1 text-[11px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-[#23252C] text-white border border-red-500/35"
                                >
                                  <KeyRound className="w-3 h-3 text-red-400" />
                                  <span>{ord.deliveryCode}</span>
                                </span>
                              )}
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                  hasGps
                                    ? 'bg-emerald-950/50 text-emerald-300 border-emerald-500/35'
                                    : 'bg-[#23252C] text-[#BDBDBD] border-white/10'
                                }`}
                              >
                                {hasGps ? 'GPS دقيق' : 'عنوان نصي'}
                              </span>
                            </div>
                            <h4 className="text-sm font-bold text-white mt-1.5">
                              {ord.customerName}
                            </h4>
                          </div>
                          <span className="text-sm font-extrabold text-emerald-400 shrink-0">
                            {ord.grandTotal} ج.م
                          </span>
                        </div>

                        <div className="bg-[#16171B] rounded-xl p-3 border border-white/[0.06] space-y-1.5 text-xs">
                          <div className="flex items-start gap-1.5 text-[#E0E0E0]">
                            <MapPin className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                            <span className="leading-relaxed">
                              {ord.address}
                              {ord.floorApartment && ord.floorApartment !== '***'
                                ? ` (${ord.floorApartment})`
                                : ''}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#BDBDBD]">
                            <span dir="ltr" className="font-mono">
                              {ord.phone}
                            </span>
                            {hasGps && (
                              <span dir="ltr" className="font-mono text-emerald-400">
                                {ord.location.lat.toFixed(5)}, {ord.location.lng.toFixed(5)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={mapsHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="flex-1 min-w-[140px] py-2 px-3 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>فتح في خرائط جوجل</span>
                            <ExternalLink className="w-3 h-3 opacity-80" />
                          </a>

                          {ord.deliveryCode && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const url = buildDeliveryPortalUrl(invNum, ord.deliveryCode);
                                navigator.clipboard.writeText(url);
                                showToast(
                                  `تم نسخ رابط التوصيل المباشر (${ord.deliveryCode})`,
                                  'success'
                                );
                              }}
                              className="py-2 px-3 rounded-xl bg-[#23252C] hover:bg-[#2E313A] text-white border border-white/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5 text-emerald-400" />
                              <span>نسخ رابط الدليفري</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 3: MENU PRODUCTS ================= */}
          {activeTab === 'menu' && (
            <div className="space-y-4 max-w-6xl">
              <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
                  <div className="relative w-full sm:w-80">
                    <Search className="w-4 h-4 text-[#8E8E8E] absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="ابحث بالاسم، الوصف، السعر، أو القسم..."
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl pr-10 pl-3.5 py-2 text-xs text-white placeholder-[#707070] outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                    <button
                      type="button"
                      onClick={() => setIsAdvancedFilterOpen(!isAdvancedFilterOpen)}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 bg-[#23252C] hover:bg-[#2E313A] border border-white/[0.08] text-white cursor-pointer"
                    >
                      <Filter className="w-3.5 h-3.5 text-red-400" />
                      <span>فلاتر دقيقة</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsResetConfirmOpen(true)}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 bg-[#23252C] hover:bg-[#2E313A] border border-white/[0.08] text-[#BDBDBD] hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>استعادة الأصلي</span>
                    </button>

                    <span className="text-xs text-[#BDBDBD]">
                      المعروض: <strong className="text-white">{filteredItems.length}</strong> /{' '}
                      {menuItems.length}
                    </span>
                  </div>
                </div>

                {isAdvancedFilterOpen && (
                  <div className="pt-3 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
                    <div>
                      <label className="text-[11px] text-[#BDBDBD] block mb-1">أدنى سعر</label>
                      <input
                        type="number"
                        value={minPriceFilter}
                        onChange={(e) => setMinPriceFilter(e.target.value)}
                        placeholder="من..."
                        className="w-full bg-[#111113] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-[#BDBDBD] block mb-1">أقصى سعر</label>
                      <input
                        type="number"
                        value={maxPriceFilter}
                        onChange={(e) => setMaxPriceFilter(e.target.value)}
                        placeholder="إلى..."
                        className="w-full bg-[#111113] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-[#BDBDBD] block mb-1">الترتيب</label>
                      <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as any)}
                        className="w-full bg-[#111113] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer"
                      >
                        <option value="default">الافتراضي</option>
                        <option value="price-asc">السعر: الأقل</option>
                        <option value="price-desc">السعر: الأعلى</option>
                        <option value="name">أبجدياً</option>
                        <option value="rating">التقييم</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] text-[#BDBDBD] block mb-1">الأحجام</label>
                      <select
                        value={sizeFilter}
                        onChange={(e) => setSizeFilter(e.target.value as any)}
                        className="w-full bg-[#111113] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer"
                      >
                        <option value="all">الكل</option>
                        <option value="multiple">أحجام متعددة</option>
                        <option value="single">حجم واحد</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] text-[#BDBDBD] block mb-1">حالة التوفر</label>
                      <select
                        value={availabilityFilter}
                        onChange={(e) => setAvailabilityFilter(e.target.value as any)}
                        className="w-full bg-[#111113] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer"
                      >
                        <option value="all">الكل</option>
                        <option value="available">متاح فقط</option>
                        <option value="unavailable">غير متاح</option>
                      </select>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    className={`px-3 py-1.5 rounded-lg whitespace-nowrap font-bold cursor-pointer ${
                      selectedCategory === 'all'
                        ? 'bg-[#D92B2B] text-white'
                        : 'bg-[#23252C] text-[#BDBDBD] hover:text-white'
                    }`}
                  >
                    جميع الأصناف ({categoryCounts.all || 0})
                  </button>
                  {sortedCategories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`px-3 py-1.5 rounded-lg whitespace-nowrap font-bold cursor-pointer ${
                        selectedCategory === cat.id
                          ? 'bg-[#D92B2B] text-white'
                          : 'bg-[#23252C] text-[#BDBDBD] hover:text-white'
                      }`}
                    >
                      {cat.name} ({categoryCounts[cat.id] || 0})
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredItems.map((dish) => {
                  const isEditingPrice = inlinePriceId === dish.id;
                  const isAvailable = dish.available !== false;
                  return (
                    <div
                      key={dish.id}
                      className={`bg-[#1B1C20] border rounded-2xl p-3.5 flex flex-col justify-between transition-colors ${
                        isAvailable
                          ? 'border-white/[0.08] hover:border-white/[0.16]'
                          : 'border-red-500/30 opacity-75'
                      }`}
                    >
                      <div className="flex gap-3">
                        <div className="w-20 h-20 rounded-xl shrink-0 bg-[#16171B] border border-white/[0.06] flex items-center justify-center p-1.5">
                          <img
                            src={dish.image}
                            alt={dish.name}
                            loading="lazy"
                            className="w-full h-full object-contain pointer-events-none"
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-1.5">
                            <h4 className="text-sm font-bold text-white truncate">{dish.name}</h4>
                            {Number(dish.discountPercent || 0) > 0 && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#D92B2B] text-white shrink-0">
                                -{dish.discountPercent}%
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-[#8E8E8E] block mt-0.5">
                            {sortedCategories.find((c) => c.id === dish.category)?.name ||
                              dish.category}
                          </span>
                          <p className="text-[11px] text-[#BDBDBD] line-clamp-2 mt-1 leading-relaxed">
                            {dish.description}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
                        <div>
                          {isEditingPrice ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min="1"
                                autoFocus
                                value={inlinePriceVal}
                                onChange={(e) => setInlinePriceVal(Number(e.target.value))}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleQuickPriceSave(dish);
                                  if (e.key === 'Escape') setInlinePriceId(null);
                                }}
                                className="w-16 bg-[#111113] border border-[#D92B2B] rounded-lg px-2 py-0.5 text-xs text-white font-bold text-center outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleQuickPriceSave(dish)}
                                className="p-1 rounded-md bg-emerald-600 text-white cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setInlinePriceId(dish.id);
                                setInlinePriceVal(dish.defaultPrice);
                              }}
                              className="flex items-center gap-1 text-xs font-bold text-white bg-[#23252C] hover:bg-[#2E313A] px-2.5 py-1 rounded-lg border border-white/[0.08] cursor-pointer"
                            >
                              <span>{dish.defaultPrice} ج.م</span>
                              <Edit2 className="w-3 h-3 text-[#8E8E8E]" />
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleToggleDishAvailability(dish)}
                            className={`p-1.5 rounded-lg border text-[10px] font-bold cursor-pointer ${
                              isAvailable
                                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                : 'bg-red-500/15 border-red-500/35 text-red-300'
                            }`}
                            title={isAvailable ? 'متاح - اضغط للإيقاف' : 'غير متاح - اضغط للتفعيل'}
                          >
                            {isAvailable ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleDishFeatured(dish)}
                            className={`p-1.5 rounded-lg border cursor-pointer ${
                              dish.isFeatured
                                ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                                : 'bg-[#23252C] border-white/[0.06] text-[#8E8E8E] hover:text-amber-300'
                            }`}
                            title="تمييز الصنف"
                          >
                            <Star className={`w-3.5 h-3.5 ${dish.isFeatured ? 'fill-amber-400' : ''}`} />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingDish(dish);
                              setIsDishModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg bg-[#23252C] hover:bg-[#2E313A] border border-white/[0.06] text-[#BDBDBD] hover:text-white cursor-pointer"
                            title="تعديل"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeletingDishId(dish.id)}
                            className="p-1.5 rounded-lg bg-[#23252C] hover:bg-red-500/20 border border-white/[0.06] text-[#BDBDBD] hover:text-red-300 cursor-pointer"
                            title="حذف"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================= TAB 4: CATEGORIES ================= */}
          {activeTab === 'categories' && (
            <div className="space-y-4 max-w-6xl">
              <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-white">إدارة التصنيفات والخصومات</h2>
                  <p className="text-[11px] text-[#BDBDBD]">
                    تعديل الترتيب والظهور والصور والخصم المباشر لكل قسم في المنيو
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSeedDefaultCategories}
                    className="px-3.5 py-2 rounded-xl bg-[#23252C] hover:bg-[#2E313A] border border-white/[0.08] text-xs font-bold text-[#BDBDBD] hover:text-white cursor-pointer"
                  >
                    مزامنة التصنيفات الافتراضية
                  </button>
                  <button
                    type="button"
                    onClick={openCreateCategory}
                    className="px-4 py-2 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-xs font-extrabold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة تصنيف</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {sortedCategories.map((cat) => (
                  <div
                    key={cat.id}
                    className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col justify-between"
                  >
                    <div className="relative h-32 bg-[#16171B]">
                      <img
                        src={cat.image || '/assets/aistudio/Unknown-13_180cecda.webp'}
                        alt={cat.name}
                        className="w-full h-full object-cover object-center"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
                      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                        <span className="text-[10px] font-bold bg-black/70 border border-white/[0.1] px-2 py-0.5 rounded-md text-white">
                          ترتيب: {cat.sortOrder ?? 1}
                        </span>
                        {Number(cat.discountPercent || 0) > 0 && (
                          <span className="text-[10px] font-extrabold bg-[#D92B2B] px-2 py-0.5 rounded-md text-white">
                            خصم {cat.discountPercent}%
                          </span>
                        )}
                      </div>
                      <div className="absolute bottom-2.5 right-3 left-3">
                        <h3 className="text-sm font-bold text-white">{cat.name}</h3>
                        <p className="text-[11px] text-[#BDBDBD] line-clamp-1">
                          {cat.subtitle || `${categoryCounts[cat.id] || 0} صنف`}
                        </p>
                      </div>
                    </div>

                    <div className="p-3 flex items-center justify-between border-t border-white/[0.06]">
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md ${
                          cat.visible !== false
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-red-500/15 text-red-300'
                        }`}
                      >
                        {cat.visible !== false ? 'ظاهر بالموقع' : 'مخفي'}
                      </span>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditCategory(cat)}
                          className="p-2 rounded-lg bg-[#23252C] hover:bg-[#2E313A] text-white cursor-pointer"
                          title="تعديل التصنيف"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(cat)}
                          className="p-2 rounded-lg bg-[#23252C] hover:bg-red-500/20 text-[#BDBDBD] hover:text-red-300 cursor-pointer"
                          title="حذف التصنيف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ================= TAB 5: OFFERS ================= */}
          {activeTab === 'offers' && (
            <div className="space-y-4 max-w-6xl">
              <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-white">إدارة العروض الترويجية والخصومات</h2>
                  <p className="text-[11px] text-[#BDBDBD]">
                    تُطبق الخصومات تلقائياً في المنيو والسلة وعلى الخادم عند إتمام الطلب
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateOffer}
                  className="px-4 py-2 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-xs font-extrabold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>إنشاء عرض جديد</span>
                </button>
              </div>

              {offers.length === 0 ? (
                <div className="text-center py-16 bg-[#1B1C20] rounded-2xl border border-white/[0.08]">
                  <Tag className="w-11 h-11 text-[#606060] mx-auto mb-3" />
                  <h3 className="text-sm font-bold text-white">لا توجد عروض مسجلة حالياً</h3>
                  <p className="text-xs text-[#8E8E8E] mt-1">
                    أضف عرضاً لتفعيل قسم العروض الخاصة في الصفحة الرئيسية
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {offers.map((offer) => {
                    const isValidNow = isOfferCurrentlyValid(offer);
                    return (
                      <div
                        key={offer.id}
                        className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col justify-between gap-4"
                      >
                        {offer.bannerImage && (
                          <div className="w-full h-36 bg-[#111113] overflow-hidden border-b border-white/[0.06]">
                            <img
                              src={offer.bannerImage}
                              alt={offer.title}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        )}
                        <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold px-2.5 py-1 rounded-md bg-[#D92B2B] text-white">
                                خصم {offer.discountPercent}%
                              </span>
                              <span
                                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md ${
                                  isValidNow
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : 'bg-[#23252C] text-[#8E8E8E]'
                                }`}
                              >
                                {isValidNow ? 'ساري الآن' : 'غير فعّال حالياً'}
                              </span>
                            </div>
                            <h3 className="text-base font-bold text-white">{offer.title}</h3>
                            {offer.description && (
                              <p className="text-xs text-[#BDBDBD] leading-relaxed">
                                {offer.description}
                              </p>
                            )}
                            <div className="flex flex-wrap gap-3 text-[11px] text-[#8E8E8E] pt-1">
                              <span>
                                النطاق:{' '}
                                {offer.targetType === 'all'
                                  ? 'جميع المنتجات'
                                  : offer.targetType === 'category'
                                  ? sortedCategories.find((c) => c.id === offer.categoryId)?.name ||
                                    'تصنيف محدد'
                                  : `${offer.itemIds?.length || 0} أصناف محددة`}
                              </span>
                              {(offer.startDate || offer.endDate) && (
                                <span className="flex items-center gap-1">
                                  <Calendar className="w-3.5 h-3.5" />
                                  {offer.startDate || 'الآن'} — {offer.endDate || 'مفتوح'}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="pt-3 border-t border-white/[0.06] flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEditOffer(offer)}
                              className="px-3 py-1.5 rounded-lg bg-[#23252C] hover:bg-[#2E313A] text-xs font-bold text-white cursor-pointer flex items-center gap-1"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              <span>تعديل</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteOffer(offer)}
                              className="px-3 py-1.5 rounded-lg bg-[#23252C] hover:bg-red-500/20 text-xs font-bold text-[#BDBDBD] hover:text-red-300 cursor-pointer flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>حذف</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 5b: CUSTOMER REVIEWS MODERATION ================= */}
          {activeTab === 'reviews' && (
            <div className="space-y-4 max-w-6xl">
              <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <span>إدارة تقييمات العملاء ({reviews.length})</span>
                      <span className="inline-flex items-center gap-1 text-[11px] bg-[#23252C] px-2 py-0.5 rounded-md text-amber-300 border border-white/[0.08]">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        <span>{reviewsAvgRating}</span>
                      </span>
                    </h2>
                    <p className="text-[11px] text-[#BDBDBD]">
                      مراجعة تقييمات العملاء وحذف أي تعليق أو مسح جميع التقييمات دفعة واحدة
                    </p>
                  </div>
                </div>

                {reviews.length > 0 && (
                  <button
                    type="button"
                    disabled={isPurgingReviews}
                    onClick={() => setIsPurgeReviewsConfirmOpen(true)}
                    className="px-4 py-2 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-xs font-extrabold text-white flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>مسح جميع التقييمات</span>
                  </button>
                )}
              </div>

              {reviews.length === 0 ? (
                <div className="text-center py-16 bg-[#1B1C20] rounded-2xl border border-white/[0.08]">
                  <Star className="w-11 h-11 text-[#606060] mx-auto mb-3" />
                  <h3 className="text-sm font-bold text-white">لا توجد تقييمات مسجلة حالياً</h3>
                  <p className="text-xs text-[#8E8E8E] mt-1">
                    ستظهر هنا تقييمات العملاء المرسلة من الموقع لإدارتها ومراجعتها
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {reviews.map((rev) => {
                    const isDeleting = deletingReviewId === rev.id;
                    const formattedDate = rev.createdAt
                      ? new Intl.DateTimeFormat('ar-EG', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        }).format(new Date(rev.createdAt))
                      : '';
                    return (
                      <div
                        key={rev.id}
                        className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-4 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <h4 className="text-sm font-bold text-white">
                                  {rev.customerName || 'عميل'}
                                </h4>
                                {rev.verified && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                    موثق
                                  </span>
                                )}
                              </div>
                              {formattedDate && (
                                <span className="text-[11px] text-[#8E8E8E] block mt-0.5">
                                  {formattedDate}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-0.5 shrink-0">
                              {[1, 2, 3, 4, 5].map((starNum) => (
                                <Star
                                  key={starNum}
                                  className={`w-3.5 h-3.5 ${
                                    starNum <= (Number(rev.rating) || 5)
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-[#444]'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>

                          {rev.dishName && (
                            <span className="inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-[#23252C] text-red-300 border border-red-500/25">
                              {rev.dishName}
                            </span>
                          )}

                          <p className="text-xs text-[#E5E5E5] leading-relaxed bg-[#16171B] border border-white/[0.06] rounded-xl p-3">
                            {rev.comment}
                          </p>
                        </div>

                        <div className="flex items-center justify-end pt-2 border-t border-white/[0.06]">
                          <button
                            type="button"
                            disabled={isDeleting || !rev.id}
                            onClick={() => handleDeleteReview(rev)}
                            className="px-3 py-1.5 rounded-lg bg-[#23252C] hover:bg-[#D92B2B] text-xs font-bold text-red-300 hover:text-white cursor-pointer flex items-center gap-1.5 transition-colors disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{isDeleting ? 'جاري الحذف...' : 'حذف التقييم'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 6: SITE CONTENT & SETTINGS ================= */}
          {activeTab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="space-y-5 max-w-4xl">
              {/* Visual No-Code Hero Slide Editor */}
              <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
                  <div>
                    <h2 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-red-400" />
                      <span>تعديل صور وكلام الهيرو الرئيسي (بدون أي كود)</span>
                    </h2>
                    <p className="text-[11.5px] text-[#BDBDBD] mt-0.5">
                      اختر أي شريحة، غيّر صورتها برفع صورة من جهازك أو من صور المطعم، وعدّل الكلام الظاهر فوقها فوراً.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetDefaultHeroSlides}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#23252C] hover:bg-[#2C2F38] border border-white/10 text-[11px] font-bold text-[#E0E0E0] cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>الافتراضي</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddHeroSlide}
                      disabled={heroSlidesList.length >= 5}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] disabled:opacity-45 text-white text-[11px] font-extrabold cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>شريحة جديدة ({heroSlidesList.length}/5)</span>
                    </button>
                  </div>
                </div>

                {/* Slide Selector Bar */}
                <div className="flex flex-wrap items-center gap-2">
                  {heroSlidesList.map((sl, idx) => {
                    const isSelected = idx === safeHeroSlideIdx;
                    const slideCategoryLabel =
                      sortedCategories.find((c) => c.id === sl.targetCategoryId)?.name || 'بانر مصمم';
                    return (
                      <button
                        key={sl.id || idx}
                        type="button"
                        onClick={() => setActiveHeroSlideIdx(idx)}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-right transition-all cursor-pointer max-w-[210px] ${
                          isSelected
                            ? 'bg-[#241315] border-[#D92B2B] text-white shadow-sm'
                            : 'bg-[#111113] border-white/[0.08] text-[#BDBDBD] hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <img
                          src={sl.image}
                          alt={sl.headline || slideCategoryLabel}
                          className="w-12 h-6 rounded-lg object-cover bg-[#F7F1E5] shrink-0"
                        />
                        <div className="min-w-0">
                          <span className="block text-[10px] font-extrabold text-red-400">
                            شريحة {idx + 1}
                          </span>
                          <span className="block text-[11px] font-bold truncate">
                            {sl.headline || slideCategoryLabel}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Live Visual Hero Preview */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-[#BDBDBD]">
                    <span className="font-bold text-white">
                      معاينة حية للشريحة {safeHeroSlideIdx + 1} كما يراها العميل
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleMoveHeroSlide(safeHeroSlideIdx, -1)}
                        disabled={safeHeroSlideIdx === 0}
                        title="تقديم الشريحة"
                        className="p-1.5 rounded-lg bg-[#111113] border border-white/10 text-[#BDBDBD] hover:text-white disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveHeroSlide(safeHeroSlideIdx, 1)}
                        disabled={safeHeroSlideIdx >= heroSlidesList.length - 1}
                        title="تأخير الشريحة"
                        className="p-1.5 rounded-lg bg-[#111113] border border-white/10 text-[#BDBDBD] hover:text-white disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteHeroSlide(safeHeroSlideIdx)}
                        disabled={heroSlidesList.length <= 1}
                        title="حذف هذه الشريحة"
                        className="p-1.5 rounded-lg bg-red-950/50 border border-red-500/30 text-red-300 hover:bg-red-900/70 disabled:opacity-35 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-[#F7F1E5] aspect-[2.36/1]">
                    <img
                      src={activeHeroSlide.image}
                      alt={activeHeroSlide.headline || 'معاينة الهيرو'}
                      className="w-full h-full object-cover object-center"
                    />
                    {activeHeroSlide.headline?.trim() || activeHeroSlide.subline?.trim() ? (
                      <>
                        <div className="absolute inset-0 bg-gradient-to-t from-[#111113]/92 via-[#111113]/30 to-transparent" />
                        <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6 flex flex-wrap items-end justify-between gap-3">
                          <div className="space-y-1.5 max-w-xl">
                            {activeHeroSlide.badge?.trim() && (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#D92B2B] text-white text-[11px] font-extrabold shadow">
                                <Flame className="w-3.5 h-3.5" />
                                <span>{activeHeroSlide.badge}</span>
                              </span>
                            )}
                            {activeHeroSlide.headline?.trim() && (
                              <h3 className="text-base sm:text-xl font-extrabold text-white drop-shadow leading-snug">
                                {activeHeroSlide.headline}
                              </h3>
                            )}
                            {activeHeroSlide.subline?.trim() && (
                              <p className="text-[11px] sm:text-xs text-[#E5E5E5]/90 font-medium line-clamp-2">
                                {activeHeroSlide.subline}
                              </p>
                            )}
                          </div>
                          <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D92B2B] text-white text-xs font-extrabold shadow shrink-0">
                            <span>اطلب العرض الآن</span>
                            <ArrowLeft className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="absolute bottom-2 left-2 sm:bottom-3.5 sm:left-4 flex items-center gap-1.5 sm:gap-2">
                        {activeHeroSlide.badge?.trim() && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#111113]/85 text-white border border-white/15 text-[10px] sm:text-xs font-extrabold shadow">
                            <Flame className="w-3.5 h-3.5 text-[#EF4444]" />
                            <span>{activeHeroSlide.badge}</span>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D92B2B] text-white text-[10px] sm:text-xs font-extrabold shadow">
                          <span>اطلب العرض الآن</span>
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Image Upload + Gallery Presets + Custom URL */}
                <div className="bg-[#111113] border border-white/[0.08] rounded-xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#E0E0E0]">
                      صورة الشريحة رقم {safeHeroSlideIdx + 1}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={heroFileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleHeroImageUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => heroFileInputRef.current?.click()}
                        disabled={isUploadingHeroImage}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-white text-xs font-bold cursor-pointer disabled:opacity-60 transition-colors"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {isUploadingHeroImage
                            ? 'جاري تجهيز وضغط الصورة...'
                            : 'رفع صورة من الجهاز / الموبايل'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowHeroPresetPicker((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#23252C] hover:bg-[#2E313A] border border-white/10 text-xs font-bold text-white cursor-pointer transition-colors"
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-red-400" />
                        <span>
                          {showHeroPresetPicker ? 'إخفاء صور المطعم' : 'اختيار من صور المطعم'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {showHeroPresetPicker && (
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 max-h-48 overflow-y-auto p-2 rounded-xl bg-[#16171B] border border-white/[0.06]">
                      {FOOD_PRESETS.slice(0, 30).map((preset) => (
                        <button
                          key={preset.url}
                          type="button"
                          onClick={() => {
                            updateHeroSlide(safeHeroSlideIdx, { image: preset.url });
                            setShowHeroPresetPicker(false);
                          }}
                          className={`group/preset rounded-xl overflow-hidden border p-1 text-center cursor-pointer transition-all ${
                            activeHeroSlide.image === preset.url
                              ? 'border-[#D92B2B] bg-[#241315]'
                              : 'border-white/[0.08] bg-[#111113] hover:border-white/25'
                          }`}
                        >
                          <img
                            src={preset.url}
                            alt={preset.name}
                            className="w-full h-14 object-cover rounded-lg mb-1"
                          />
                          <span className="block text-[9.5px] text-[#E0E0E0] font-semibold truncate">
                            {preset.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] text-[#9E9E9E] mb-1">
                      أو لصق رابط صورة مباشر (اختياري)
                    </label>
                    <input
                      type="text"
                      value={activeHeroSlide.image}
                      onChange={(e) => updateHeroSlide(safeHeroSlideIdx, { image: e.target.value })}
                      placeholder="https://... أو /assets/aistudio/..."
                      className="w-full bg-[#16171B] border border-white/[0.08] focus:border-[#D92B2B] rounded-xl px-3 py-2 text-xs text-white outline-none"
                      dir="ltr"
                    />
                  </div>
                </div>

                {/* Text & Target Category Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                      نص الشارة الحمراء فوق العنوان (مثلاً: خصم 15%)
                    </label>
                    <input
                      type="text"
                      value={activeHeroSlide.badge}
                      onChange={(e) => updateHeroSlide(safeHeroSlideIdx, { badge: e.target.value })}
                      placeholder="مثال: خصم 15% أو عرض اليوم"
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                      عند ضغط العميل على الصورة يفتح قسم
                    </label>
                    <select
                      value={activeHeroSlide.targetCategoryId || ''}
                      onChange={(e) =>
                        updateHeroSlide(safeHeroSlideIdx, {
                          targetCategoryId: e.target.value || null,
                        })
                      }
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none cursor-pointer"
                    >
                      <option value="">كل المنيو / الطلب المباشر</option>
                      {sortedCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                      العنوان الرئيسي فوق الصورة (اختياري — اتركه فارغاً للبانر المصمم)
                    </label>
                    <input
                      type="text"
                      value={activeHeroSlide.headline}
                      onChange={(e) =>
                        updateHeroSlide(safeHeroSlideIdx, { headline: e.target.value })
                      }
                      placeholder="اتركه فارغاً للبانر الجاهز أو اكتب عنواناً فوق الصورة..."
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                      الكلام التوضيحي أسفل العنوان
                    </label>
                    <textarea
                      rows={2}
                      value={activeHeroSlide.subline}
                      onChange={(e) =>
                        updateHeroSlide(safeHeroSlideIdx, { subline: e.target.value })
                      }
                      placeholder="اكتب الوصف القصير الذي يظهر تحت العنوان فوق الصورة..."
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none resize-none"
                    />
                  </div>
                </div>

                {/* Quick Hero Save Row */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                  <span className="text-[11px] text-[#9E9E9E]">
                    التعديلات تظهر فوراً في الصفحة الرئيسية بمجرد الضغط على حفظ ونشر.
                  </span>
                  <button
                    type="button"
                    onClick={() => void saveSettingsNow()}
                    disabled={savingSettings}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-extrabold text-xs cursor-pointer transition-colors"
                  >
                    <Check className="w-4 h-4" />
                    <span>{savingSettings ? 'جاري النشر...' : 'حفظ ونشر الهيرو الآن'}</span>
                  </button>
                </div>
              </div>

              <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-white border-b border-white/[0.06] pb-3">
                  محتوى الهيرو الافتراضي والوصف العام
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                      العنوان العام لقسم الهيرو
                    </label>
                    <input
                      type="text"
                      value={settingsForm.heroTitle}
                      onChange={(e) =>
                        setSettingsForm((prev) => ({ ...prev, heroTitle: e.target.value }))
                      }
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                      الوصف العام للهيرو
                    </label>
                    <textarea
                      rows={2}
                      value={settingsForm.heroSubtitle}
                      onChange={(e) =>
                        setSettingsForm((prev) => ({ ...prev, heroSubtitle: e.target.value }))
                      }
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none resize-none"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-white border-b border-white/[0.06] pb-3">
                  قسم الاستلام من المطعم
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                      عنوان الاستلام
                    </label>
                    <input
                      type="text"
                      value={settingsForm.pickupTitle}
                      onChange={(e) =>
                        setSettingsForm((prev) => ({ ...prev, pickupTitle: e.target.value }))
                      }
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                      الوقت التقديري للاستلام
                    </label>
                    <input
                      type="text"
                      value={settingsForm.pickupTimeEstimate}
                      onChange={(e) =>
                        setSettingsForm((prev) => ({
                          ...prev,
                          pickupTimeEstimate: e.target.value,
                        }))
                      }
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                      وصف الاستلام من الفرع
                    </label>
                    <textarea
                      rows={2}
                      value={settingsForm.pickupDescription}
                      onChange={(e) =>
                        setSettingsForm((prev) => ({
                          ...prev,
                          pickupDescription: e.target.value,
                        }))
                      }
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none resize-none"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-white border-b border-white/[0.06] pb-3">
                  بيانات التواصل والفوتر
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                      الهاتف الأساسي
                    </label>
                    <input
                      type="text"
                      value={settingsForm.contactPhone}
                      onChange={(e) =>
                        setSettingsForm((prev) => ({ ...prev, contactPhone: e.target.value }))
                      }
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                      dir="ltr"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                      الهاتف الإضافي
                    </label>
                    <input
                      type="text"
                      value={settingsForm.secondaryPhone}
                      onChange={(e) =>
                        setSettingsForm((prev) => ({ ...prev, secondaryPhone: e.target.value }))
                      }
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                      dir="ltr"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                      رقم الواتساب (بدون +)
                    </label>
                    <input
                      type="text"
                      value={settingsForm.whatsappPhone}
                      onChange={(e) =>
                        setSettingsForm((prev) => ({ ...prev, whatsappPhone: e.target.value }))
                      }
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                      dir="ltr"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                      العنوان
                    </label>
                    <input
                      type="text"
                      value={settingsForm.address}
                      onChange={(e) =>
                        setSettingsForm((prev) => ({ ...prev, address: e.target.value }))
                      }
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                      مواعيد العمل
                    </label>
                    <input
                      type="text"
                      value={settingsForm.workingHours}
                      onChange={(e) =>
                        setSettingsForm((prev) => ({ ...prev, workingHours: e.target.value }))
                      }
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                      نبذة الفوتر
                    </label>
                    <textarea
                      rows={2}
                      value={settingsForm.footerAbout}
                      onChange={(e) =>
                        setSettingsForm((prev) => ({ ...prev, footerAbout: e.target.value }))
                      }
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none resize-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-6 py-3 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-white font-extrabold text-sm flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {savingSettings ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>حفظ جميع إعدادات الموقع</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
            </>
          )}
        </main>
      </div>

      {/* Add / Edit Dish Modal */}
      <AdminDishModal
        isOpen={isDishModalOpen}
        dishToEdit={editingDish}
        categories={sortedCategories}
        onClose={() => {
          setIsDishModalOpen(false);
          setEditingDish(null);
        }}
        onSave={handleSaveDish}
      />

      {/* Category Modal */}
      {isCategoryModalOpen && (
        <div
          className="fixed inset-0 z-[330] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          dir="rtl"
        >
          <form
            onSubmit={handleSaveCategory}
            className="bg-[#16171B] border border-white/[0.1] rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-base font-bold text-white">
                {editingCategory ? 'تعديل التصنيف' : 'إضافة تصنيف جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="w-8 h-8 rounded-full bg-[#23252C] text-[#BDBDBD] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#E0E0E0] mb-1">اسم التصنيف *</label>
                <input
                  type="text"
                  required
                  value={catForm.name}
                  onChange={(e) => setCatForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#E0E0E0] mb-1">الوصف المختصر</label>
                <input
                  type="text"
                  value={catForm.subtitle || ''}
                  onChange={(e) => setCatForm((p) => ({ ...p, subtitle: e.target.value }))}
                  className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#E0E0E0] mb-1">الترتيب</label>
                  <input
                    type="number"
                    min="1"
                    value={catForm.sortOrder ?? 1}
                    onChange={(e) =>
                      setCatForm((p) => ({ ...p, sortOrder: Number(e.target.value) || 1 }))
                    }
                    className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-[#E0E0E0]">خصم القسم (%)</label>
                    <button
                      type="button"
                      onClick={() => setCatForm((p) => ({ ...p, discountPercent: 0 }))}
                      className="text-[10px] font-bold text-red-400 hover:underline cursor-pointer"
                    >
                      بدون خصم (0%)
                    </button>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max="90"
                    value={catForm.discountPercent ?? 0}
                    onChange={(e) =>
                      setCatForm((p) => ({
                        ...p,
                        discountPercent: Math.max(0, Math.min(90, Number(e.target.value) || 0)),
                      }))
                    }
                    onBlur={() =>
                      setCatForm((p) => ({
                        ...p,
                        discountPercent:
                          Number(p.discountPercent) === 1
                            ? 0
                            : Math.max(0, Math.min(90, Math.round(Number(p.discountPercent) || 0))),
                      }))
                    }
                    className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2 text-sm text-white outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#E0E0E0] mb-1">صورة القسم</label>
                <select
                  value={catForm.image || '/assets/aistudio/Unknown-13_180cecda.webp'}
                  onChange={(e) => setCatForm((p) => ({ ...p, image: e.target.value }))}
                  className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3 py-2 text-sm text-white outline-none cursor-pointer"
                >
                  {CATEGORY_IMAGE_OPTIONS.map((opt) => (
                    <option key={opt.url} value={opt.url}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center justify-between bg-[#1B1C20] border border-white/[0.08] rounded-xl px-3.5 py-2.5 cursor-pointer">
                <span className="text-xs font-bold text-white">إظهار التصنيف في الواجهة</span>
                <input
                  type="checkbox"
                  checked={catForm.visible !== false}
                  onChange={(e) => setCatForm((p) => ({ ...p, visible: e.target.checked }))}
                  className="w-4 h-4 accent-[#D92B2B]"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#23252C] text-xs font-bold text-[#BDBDBD] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingCategory}
                className="px-5 py-2 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-xs font-extrabold text-white cursor-pointer"
              >
                {savingCategory ? 'جاري الحفظ...' : 'حفظ التصنيف'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Offer Modal */}
      {isOfferModalOpen && (
        <div
          className="fixed inset-0 z-[330] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md overflow-y-auto"
          dir="rtl"
        >
          <form
            onSubmit={handleSaveOffer}
            className="bg-[#16171B] border border-white/[0.1] rounded-3xl p-6 max-w-lg w-full space-y-4 shadow-2xl my-auto"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-base font-bold text-white">
                {editingOffer ? 'تعديل العرض' : 'إنشاء عرض جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setIsOfferModalOpen(false)}
                className="w-8 h-8 rounded-full bg-[#23252C] text-[#BDBDBD] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#E0E0E0] mb-1">عنوان العرض *</label>
                <input
                  type="text"
                  required
                  value={offerForm.title}
                  onChange={(e) => setOfferForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="مثال: عرض الويك إند على المشويات"
                  className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#E0E0E0] mb-1">تفاصيل العرض</label>
                <textarea
                  rows={2}
                  value={offerForm.description}
                  onChange={(e) => setOfferForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2 text-sm text-white outline-none resize-none"
                />
              </div>

              {/* Offer Banner Image Upload */}
              <div className="p-3.5 rounded-2xl bg-[#1B1C20] border border-white/[0.08] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-red-400" />
                    صورة العرض الترويجية (اختياري)
                  </span>
                  {offerForm.bannerImage && (
                    <button
                      type="button"
                      onClick={() => setOfferForm((p) => ({ ...p, bannerImage: null }))}
                      className="text-[11px] text-red-400 hover:underline font-bold cursor-pointer"
                    >
                      إزالة الصورة
                    </button>
                  )}
                </div>

                {offerForm.bannerImage && (
                  <div className="w-full aspect-[16/9] max-h-36 rounded-xl overflow-hidden bg-[#111113] border border-white/[0.08]">
                    <img
                      src={offerForm.bannerImage}
                      alt="معاينة صورة العرض"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    ref={offerImageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleOfferBannerUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isUploadingOfferImage}
                    onClick={() => offerImageInputRef.current?.click()}
                    className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#23252C] hover:bg-[#2E313A] border border-white/[0.1] text-white text-xs font-bold transition-colors cursor-pointer shrink-0 disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5 text-red-400" />
                    <span>{isUploadingOfferImage ? 'جاري الرفع...' : 'رفع صورة من جهازك'}</span>
                  </button>
                  <input
                    type="text"
                    dir="ltr"
                    value={offerForm.bannerImage || ''}
                    onChange={(e) =>
                      setOfferForm((p) => ({ ...p, bannerImage: e.target.value || null }))
                    }
                    placeholder="أو الصق رابط صورة مباشر https://..."
                    className="flex-1 bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3 py-2 text-xs text-white placeholder-[#707070] outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#E0E0E0] mb-1">نسبة الخصم % *</label>
                  <input
                    type="number"
                    min="2"
                    max="90"
                    required
                    value={offerForm.discountPercent}
                    onChange={(e) =>
                      setOfferForm((p) => ({
                        ...p,
                        discountPercent: Math.max(0, Math.min(90, Number(e.target.value) || 0)),
                      }))
                    }
                    onBlur={() =>
                      setOfferForm((p) => ({
                        ...p,
                        discountPercent: Math.max(
                          2,
                          Math.min(90, Math.round(Number(p.discountPercent) || 10))
                        ),
                      }))
                    }
                    className="w-full bg-[#111113] border border-white/[0.1] rounded-xl px-3 py-2 text-sm text-white font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#E0E0E0] mb-1">تاريخ البدء</label>
                  <input
                    type="date"
                    value={offerForm.startDate || ''}
                    onChange={(e) => setOfferForm((p) => ({ ...p, startDate: e.target.value }))}
                    className="w-full bg-[#111113] border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#E0E0E0] mb-1">تاريخ الانتهاء</label>
                  <input
                    type="date"
                    value={offerForm.endDate || ''}
                    onChange={(e) => setOfferForm((p) => ({ ...p, endDate: e.target.value }))}
                    className="w-full bg-[#111113] border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-white outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#E0E0E0] mb-1">نطاق تطبيق الخصم</label>
                <select
                  value={offerForm.targetType}
                  onChange={(e) =>
                    setOfferForm((p) => ({
                      ...p,
                      targetType: e.target.value as Offer['targetType'],
                    }))
                  }
                  className="w-full bg-[#111113] border border-white/[0.1] rounded-xl px-3 py-2.5 text-sm text-white outline-none cursor-pointer"
                >
                  <option value="all">على جميع أصناف المطعم</option>
                  <option value="category">على قسم محدد</option>
                  <option value="items">على أصناف مختارة</option>
                </select>
              </div>

              {offerForm.targetType === 'category' && (
                <div>
                  <label className="block text-xs font-bold text-[#E0E0E0] mb-1">اختر القسم</label>
                  <select
                    value={offerForm.categoryId || ''}
                    onChange={(e) => setOfferForm((p) => ({ ...p, categoryId: e.target.value }))}
                    className="w-full bg-[#111113] border border-white/[0.1] rounded-xl px-3 py-2.5 text-sm text-white outline-none cursor-pointer"
                  >
                    {sortedCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {offerForm.targetType === 'items' && (
                <div className="bg-[#111113] border border-white/[0.1] rounded-xl p-3 space-y-2">
                  <input
                    type="text"
                    value={offerItemSearch}
                    onChange={(e) => setOfferItemSearch(e.target.value)}
                    placeholder="ابحث عن الأصناف لإضافتها للعرض..."
                    className="w-full bg-[#1B1C20] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                  />
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {menuItems
                      .filter(
                        (m) =>
                          !offerItemSearch.trim() ||
                          matchesArabicSearch(offerItemSearch.trim(), m.name)
                      )
                      .map((m) => {
                        const checked = (offerForm.itemIds || []).includes(m.id);
                        return (
                          <label
                            key={m.id}
                            className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-[#1B1C20] cursor-pointer text-xs"
                          >
                            <span className="truncate text-white">{m.name}</span>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const prev = offerForm.itemIds || [];
                                const next = e.target.checked
                                  ? [...prev, m.id]
                                  : prev.filter((id) => id !== m.id);
                                setOfferForm((p) => ({ ...p, itemIds: next }));
                              }}
                              className="w-4 h-4 accent-[#D92B2B]"
                            />
                          </label>
                        );
                      })}
                  </div>
                </div>
              )}

              <label className="flex items-center justify-between bg-[#1B1C20] border border-white/[0.08] rounded-xl px-3.5 py-2.5 cursor-pointer">
                <span className="text-xs font-bold text-white">تفعيل العرض الآن</span>
                <input
                  type="checkbox"
                  checked={offerForm.active}
                  onChange={(e) => setOfferForm((p) => ({ ...p, active: e.target.checked }))}
                  className="w-4 h-4 accent-[#D92B2B]"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsOfferModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#23252C] text-xs font-bold text-[#BDBDBD] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingOffer}
                className="px-5 py-2 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-xs font-extrabold text-white cursor-pointer"
              >
                {savingOffer ? 'جاري الحفظ...' : 'حفظ العرض'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Receipt Proof Zoom Modal with Confirm / Reject Actions */}
      {previewReceiptOrder && previewReceiptOrder.paymentDetails?.proofImage && (
        <div
          className="fixed inset-0 z-[340] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
          dir="rtl"
          onClick={() => setPreviewReceiptOrder(null)}
        >
          <div
            className="bg-[#16171B] border border-red-500/35 rounded-3xl p-4 sm:p-5 max-w-xl w-full space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  معاينة إيصال التحويل {cleanInvoiceDisplay(previewReceiptOrder)}
                </h3>
                <p className="text-[11px] text-[#BDBDBD]">
                  {previewReceiptOrder.customerName} • الإجمالي: {previewReceiptOrder.grandTotal} ج.م
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewReceiptOrder(null)}
                className="w-8 h-8 rounded-full bg-[#23252C] text-[#BDBDBD] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[60vh] overflow-auto rounded-2xl bg-[#111113] border border-white/[0.08] flex items-center justify-center p-2">
              <img
                src={previewReceiptOrder.paymentDetails.proofImage}
                alt="إيصال التحويل البنكي"
                className="max-w-full max-h-[55vh] object-contain rounded-xl"
              />
            </div>
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={updatingPaymentOrderId === previewReceiptOrder.id}
                onClick={() => handleVerifyOrderPayment(previewReceiptOrder, 'paid')}
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>تأكيد استلام الدفع</span>
              </button>
              <button
                type="button"
                disabled={updatingPaymentOrderId === previewReceiptOrder.id}
                onClick={() => {
                  const target = previewReceiptOrder;
                  setPreviewReceiptOrder(null);
                  setRejectingOrderTarget(target);
                  setRejectionReasonInput(
                    target.paymentRejectionReason || target.paymentDetails?.rejectionReason || ''
                  );
                }}
                className="flex-1 bg-[#D92B2B] hover:bg-[#EF4444] text-white font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-4 h-4" />
                <span>رفض الإيصال</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Receipt Reason Modal */}
      {rejectingOrderTarget && (
        <div
          className="fixed inset-0 z-[345] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          dir="rtl"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleVerifyOrderPayment(rejectingOrderTarget, 'rejected', rejectionReasonInput);
            }}
            className="bg-[#16171B] border border-red-500/40 rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <XCircle className="w-5 h-5 text-red-400" />
                <span>رفض إيصال التحويل</span>
              </h3>
              <button
                type="button"
                onClick={() => setRejectingOrderTarget(null)}
                className="w-8 h-8 rounded-full bg-[#23252C] text-[#BDBDBD] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#BDBDBD] leading-relaxed">
              طلب رقم{' '}
              <span className="font-mono font-bold text-white">
                {cleanInvoiceDisplay(rejectingOrderTarget)}
              </span>{' '}
              باسم <span className="font-bold text-white">{rejectingOrderTarget.customerName}</span>.
              سيظهر سبب الرفض للعميل فوراً في شاشة التتبع.
            </p>

            <div>
              <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                سبب الرفض (اختياري)
              </label>
              <textarea
                rows={3}
                value={rejectionReasonInput}
                onChange={(e) => setRejectionReasonInput(e.target.value)}
                placeholder="مثال: صورة الإيصال غير واضحة أو المبلغ المحول غير مطابق..."
                className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-[#707070] outline-none resize-none"
              />
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="submit"
                disabled={updatingPaymentOrderId === rejectingOrderTarget.id}
                className="flex-1 bg-[#D92B2B] hover:bg-[#EF4444] text-white font-extrabold py-2.5 rounded-xl text-xs cursor-pointer disabled:opacity-60"
              >
                {updatingPaymentOrderId === rejectingOrderTarget.id ? 'جاري التحديث...' : 'تأكيد رفض الإيصال'}
              </button>
              <button
                type="button"
                onClick={() => setRejectingOrderTarget(null)}
                className="px-4 py-2.5 bg-[#23252C] text-[#BDBDBD] hover:text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Purge All Reviews Confirmation Modal */}
      {isPurgeReviewsConfirmOpen && (
        <div
          className="fixed inset-0 z-[345] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          dir="rtl"
        >
          <div className="bg-[#16171B] border border-red-500/40 rounded-3xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-[#D92B2B]/15 text-red-400 border border-red-500/35 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-white">مسح جميع تقييمات العملاء</h3>
            <p className="text-xs text-[#BDBDBD] leading-relaxed">
              هل أنت متأكد من حذف جميع التقييمات ({reviews.length} تقييم) نهائياً من قاعدة البيانات؟ لا يمكن التراجع عن هذا الإجراء.
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                disabled={isPurgingReviews}
                onClick={handlePurgeAllReviews}
                className="flex-1 bg-[#D92B2B] hover:bg-[#EF4444] text-white font-extrabold py-2.5 rounded-xl text-xs cursor-pointer disabled:opacity-60"
              >
                {isPurgingReviews ? 'جاري المسح...' : 'نعم، امسح الكل'}
              </button>
              <button
                type="button"
                onClick={() => setIsPurgeReviewsConfirmOpen(false)}
                className="px-4 py-2.5 bg-[#23252C] text-[#BDBDBD] hover:text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Dish Confirmation Modal */}
      {deletingDishId && (
        <div
          className="fixed inset-0 z-[330] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          dir="rtl"
        >
          <div className="bg-[#16171B] border border-red-500/35 rounded-3xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-[#D92B2B]/15 text-red-400 border border-red-500/30 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-white">تأكيد حذف الصنف من القائمة</h3>
            <p className="text-xs text-[#BDBDBD] leading-relaxed">
              هل أنت متأكد من حذف{' '}
              <span className="font-bold text-white">
                "{menuItems.find((i) => i.id === deletingDishId)?.name}"
              </span>
              ؟
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => handleDeleteDish(deletingDishId)}
                className="flex-1 bg-[#D92B2B] hover:bg-[#EF4444] text-white font-extrabold py-2.5 rounded-xl text-xs cursor-pointer"
              >
                نعم، احذف
              </button>
              <button
                type="button"
                onClick={() => setDeletingDishId(null)}
                className="px-4 py-2.5 bg-[#23252C] text-[#BDBDBD] hover:text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Menu Confirmation Modal */}
      {isResetConfirmOpen && (
        <div
          className="fixed inset-0 z-[330] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          dir="rtl"
        >
          <div className="bg-[#16171B] border border-white/[0.12] rounded-3xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-[#D92B2B]/15 text-red-400 border border-red-500/30 flex items-center justify-center mx-auto">
              <RotateCcw className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-white">استعادة القائمة الأصلية</h3>
            <p className="text-xs text-[#BDBDBD] leading-relaxed">
              سيتم استعادة كافة الأصناف والأسعار الأصلية لمطعم السلطان محمود. هل تريد المتابعة؟
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleResetMenu}
                className="flex-1 bg-[#D92B2B] hover:bg-[#EF4444] text-white font-extrabold py-2.5 rounded-xl text-xs cursor-pointer"
              >
                تأكيد الاستعادة
              </button>
              <button
                type="button"
                onClick={() => setIsResetConfirmOpen(false)}
                className="px-4 py-2.5 bg-[#23252C] text-[#BDBDBD] hover:text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
