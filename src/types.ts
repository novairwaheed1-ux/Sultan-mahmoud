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
  icon: string;
}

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

export interface SiteSettings {
  heroTitle: string;
  heroSubtitle: string;
  heroImage: string;
  heroOfferEnabled: boolean;
  heroOfferBadgeText: string;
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

export interface OrderStatusHistoryEntry {
  status: 'received' | 'preparing' | 'on_the_way' | 'delivered' | 'cancelled';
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
  type: 'card' | 'wallet' | 'fawry' | 'cash';
  status: 'paid' | 'pending' | 'cash_on_delivery';
  transactionId?: string;
  bankName?: string;
  cardBrand?: 'visa' | 'mastercard' | 'meeza' | 'other';
  cardLast4?: string;
  walletProvider?:
    | 'vodafone'
    | 'orange'
    | 'etisalat'
    | 'fawry'
    | 'we'
    | 'halan'
    | 'mashreq'
    | 'instapay';
  walletSenderNumber?: string;
  walletReceiverNumber?: string;
  fawryReference?: string;
  paidAt?: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: number;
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
  status: 'received' | 'preparing' | 'on_the_way' | 'delivered' | 'cancelled';
  statusHistory?: OrderStatusHistoryEntry[];
  customerName: string;
  phone: string;
  address: string;
  floorApartment?: string;
  notes?: string;
  paymentMethod: string;
  paymentStatus?: 'paid' | 'pending' | 'cash_on_delivery';
  paymentDetails?: PaymentDetails;
  userEmail?: string;
  isGuest?: boolean;
}
