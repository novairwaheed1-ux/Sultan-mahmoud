export interface Category {
  id: string;
  name: string;
  icon: string;
  subtitle?: string;
  image?: string;
  sortOrder?: number;
  visible?: boolean;
  discountPercent?: number;
  updatedAt?: string;
}

export interface Topping {
  id: string;
  name: string;
  price: number;
  icon?: string;
}

export type ToppingOption = Topping;

export interface SizeOption {
  id: string;
  name: string;
  price: number;
  slicesOrDetail?: string;
}

export interface MenuItem {
  id: string;
  name: string;
  category: string;
  description: string;
  image: string;
  rating: number;
  calories: number;
  prepTime: string;
  defaultPrice: number;
  discountPercent?: number;
  available?: boolean;
  isFeatured?: boolean;
  orderCount?: number;
  updatedAt?: string;
  sizes: SizeOption[];
}

export interface Offer {
  id: string;
  title: string;
  description: string;
  discountPercent: number;
  startDate?: string;
  endDate?: string;
  active: boolean;
  targetType: 'all' | 'category' | 'items';
  categoryId?: string | null;
  itemIds?: string[];
  bannerImage?: string | null;
  updatedAt?: string;
}

export interface HeroSlideConfig {
  id: string;
  image: string;
  badge: string;
  headline: string;
  subline: string;
  targetCategoryId?: string | null;
}

export interface SiteSettings {
  heroTitle: string;
  heroSubtitle: string;
  heroImage: string;
  heroOfferEnabled: boolean;
  heroOfferBadgeText: string;
  heroSlides?: HeroSlideConfig[];
  pickupTitle: string;
  pickupDescription: string;
  pickupTimeEstimate: string;
  contactPhone: string;
  secondaryPhone: string;
  whatsappPhone: string;
  address: string;
  workingHours: string;
  footerAbout: string;
  updatedAt?: string;
}

export type OrderType = 'delivery' | 'pickup';

export type OrderStatus = 'received' | 'preparing' | 'on_the_way' | 'delivered' | 'cancelled';

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  timestamp: string;
  label: string;
  updatedBy?: string;
}

export interface CartItem {
  id: string;
  menuItemId: string;
  name: string;
  price: number;
  originalPrice?: number;
  discountPercent?: number;
  quantity: number;
  sizeId: string;
  sizeName: string;
  image: string;
  description: string;
  category?: string;
  toppings?: string[];
  toppingIds?: string[];
}

export interface OrderItemDetail {
  menuItemId?: string;
  name: string;
  quantity: number;
  price: number;
  sizeId?: string;
  sizeName: string;
  toppings?: string[];
  toppingIds?: string[];
}

export interface PaymentDetails {
  type: 'cash' | 'bank_transfer';
  status: 'paid' | 'pending_verification' | 'cash_on_delivery' | 'rejected';
  transactionId?: string;
  transferMethodLabel?: string;
  transferReference?: string;
  proofImage?: string;
  uploadedAt?: string;
  paidAt?: string;
  rejectionReason?: string;
  verifiedAt?: string;
  verifiedBy?: string;
}

export interface OrderLocation {
  lat: number;
  lng: number;
  accuracy?: number;
  formattedAddress?: string;
  googleMapsUrl: string;
  source?: 'gps' | 'map_pin' | 'manual';
  capturedAt?: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: number;
  deliveryCode?: string;
  createdAt: string;
  formattedDate: string;
  orderType?: OrderType;
  items: OrderItemDetail[];
  itemsCount: number;
  subtotal: number;
  discountTotal?: number;
  appliedOfferTitle?: string;
  deliveryFee: number;
  grandTotal: number;
  status: OrderStatus;
  statusHistory?: OrderStatusHistoryEntry[];
  customerName: string;
  phone: string;
  address: string;
  floorApartment?: string;
  notes?: string;
  location?: OrderLocation | null;
  paymentMethod: string;
  paymentStatus?: 'paid' | 'pending_verification' | 'pending' | 'cash_on_delivery' | 'rejected';
  paymentRejectionReason?: string;
  paymentDetails?: PaymentDetails;
  userEmail?: string;
  isGuest?: boolean;
}

export interface CustomerReview {
  id?: string;
  userId?: string;
  userEmail?: string;
  customerName: string;
  rating: number;
  comment: string;
  dishId?: string;
  dishName?: string;
  createdAt?: string;
  verified?: boolean;
}

export interface KitchenInfo {
  isOpen: boolean;
  statusLabel: string;
  avgPrepMinutes: number;
  deliveryMinutes: number;
  phone: string;
  address: string;
  branch: string;
}

export interface UserProfile {
  uid?: string;
  name: string;
  email: string;
  phone?: string;
  avatar?: string;
  provider?: 'google';
  isLoggedIn: boolean;
  rememberMe?: boolean;
}

export type AdminTab =
  | 'overview'
  | 'orders'
  | 'delivery_map'
  | 'menu'
  | 'categories'
  | 'offers'
  | 'reviews'
  | 'settings';
