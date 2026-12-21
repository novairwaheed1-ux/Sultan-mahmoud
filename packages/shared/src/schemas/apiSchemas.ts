import { z } from 'zod';

const safeIdRegex = /^[a-zA-Z0-9_\-:.]{1,128}$/;

export const PasscodeSchema = z.object({
  passcode: z
    .string()
    .trim()
    .min(1, 'يرجى إدخال رمز المرور أولاً.')
    .max(128, 'رمز المرور أطول من الحد المسموح.'),
});

export const ClaimPasscodeSchema = z.object({
  passcode: z
    .string()
    .trim()
    .min(8, 'يجب أن تتكون كلمة مرور الإدارة من 8 أحرف على الأقل.')
    .max(128, 'كلمة المرور أطول من الحد المسموح.'),
});

export const DeliveryLookupSchema = z
  .object({
    orderNumber: z.union([z.string().trim().min(1), z.number().int().positive()]),
    deliveryCode: z.string().trim().max(24).optional(),
    deliveryPasscode: z.string().trim().max(64).optional(),
  })
  .refine(
    (v) =>
      Boolean(
        (v.deliveryCode && v.deliveryCode.trim().length >= 3) ||
          (v.deliveryPasscode && v.deliveryPasscode.trim().length >= 3)
      ),
    { message: 'يرجى إدخال رقم الطلب وكلمة مرور الدليفري أو شفرة التوصيل.' }
  );

export const DeliveryStatusSchema = z
  .object({
    orderNumber: z.union([z.string().trim().min(1), z.number().int().positive()]),
    deliveryCode: z.string().trim().max(24).optional(),
    deliveryPasscode: z.string().trim().max(64).optional(),
    status: z.enum(['on_the_way', 'delivered'], {
      error: 'حالة التوصيل المطلوبة غير صالحة.',
    }),
  })
  .refine(
    (v) =>
      Boolean(
        (v.deliveryCode && v.deliveryCode.trim().length >= 3) ||
          (v.deliveryPasscode && v.deliveryPasscode.trim().length >= 3)
      ),
    { message: 'يرجى إدخال بيانات التحقق الخاصة بالدليفري.' }
  );

export const ReverseGeocodeSchema = z.object({
  lat: z.coerce.number().min(-90, 'إحداثيات العرض غير صالحة.').max(90, 'إحداثيات العرض غير صالحة.'),
  lng: z.coerce.number().min(-180, 'إحداثيات الطول غير صالحة.').max(180, 'إحداثيات الطول غير صالحة.'),
});

export const OrderLocationSchema = z
  .object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    accuracy: z.number().min(0).max(100000).optional(),
    formattedAddress: z.string().trim().max(400).optional(),
    googleMapsUrl: z.string().trim().max(500).optional(),
    source: z.enum(['gps', 'map_pin', 'map_picker', 'manual']).optional(),
    capturedAt: z.string().trim().max(64).optional(),
  })
  .nullable()
  .optional();

export const OrderLineSchema = z.object({
  menuItemId: z.string().trim().min(1, 'معرف الصنف مطلوب').max(128),
  name: z.string().trim().max(200).optional(),
  quantity: z.coerce.number().int().min(1, 'كمية الصنف غير صالحة').max(99, 'الكمية تتجاوز الحد الأقصى'),
  price: z.number().min(0).max(100000).optional(),
  sizeId: z.string().trim().max(64).optional(),
  sizeName: z.string().trim().max(100).optional(),
  toppings: z.array(z.string().trim().max(100)).max(20).optional(),
  toppingIds: z.array(z.string().trim().max(100)).max(20).optional(),
});

export const PaymentDetailsSchema = z
  .object({
    type: z.enum(['cash', 'bank_transfer']),
    status: z.enum(['paid', 'pending_verification', 'cash_on_delivery', 'rejected']),
    transactionId: z.string().trim().max(128).optional(),
    transferMethodLabel: z.string().trim().max(128).optional(),
    transferReference: z.string().trim().max(160).optional(),
    proofImage: z.string().max(450000).optional(),
    uploadedAt: z.string().max(64).optional(),
    paidAt: z.string().max(64).optional(),
    rejectionReason: z.string().max(300).optional(),
    verifiedAt: z.string().max(64).optional(),
    verifiedBy: z.string().max(160).optional(),
  })
  .nullable()
  .optional();

export const OrderSealSchema = z.object({
  idempotencyKey: z.string().trim().max(140).optional(),
  orderId: z.string().trim().regex(safeIdRegex, 'معرف الطلب غير صالح').optional(),
  orderNumber: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  orderType: z.enum(['delivery', 'pickup']).default('delivery'),
  customerName: z.string().trim().min(1, 'اسم العميل مطلوب').max(140),
  phone: z.string().trim().min(7, 'رقم الهاتف غير صحيح').max(32),
  address: z.string().trim().max(400).optional(),
  floorApartment: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(400).optional(),
  location: OrderLocationSchema,
  userEmail: z.string().trim().max(180).nullable().optional(),
  items: z.array(OrderLineSchema).min(1, 'يجب أن يحتوي الطلب على صنف واحد على الأقل').max(80),
  status: z
    .enum(['received', 'preparing', 'on_the_way', 'delivered', 'cancelled'])
    .default('preparing'),
  paymentMethod: z.string().trim().max(140).optional(),
  paymentStatus: z
    .enum(['paid', 'pending_verification', 'pending', 'cash_on_delivery', 'rejected'])
    .optional(),
  createdAtIso: z.string().trim().max(64).optional(),
  formattedDate: z.string().trim().max(140).optional(),
  paymentDetails: PaymentDetailsSchema,
});

export const OrderStatusUpdateSchema = z.object({
  status: z.enum(['received', 'preparing', 'on_the_way', 'delivered', 'cancelled'], {
    error: 'حالة الطلب غير صالحة.',
  }),
});

export const OrderPaymentUpdateSchema = z.object({
  paymentStatus: z.enum(['paid', 'rejected', 'pending_verification'], {
    error: 'حالة الدفع غير صالحة.',
  }),
  reason: z.string().trim().max(300).optional(),
});

export const EncryptedEnvelopeSchema = z.object({
  alg: z.literal('AES-256-GCM'),
  v: z.number().optional(),
  iv: z.string().min(1),
  tag: z.string().min(1),
  ct: z.string().min(1),
  aad: z.string().optional(),
});

export const OrderUnsealSchema = z.object({
  envelope: EncryptedEnvelopeSchema,
});

export const CryptoSealSchema = z
  .object({
    payload: z.unknown(),
    context: z.string().trim().max(64).optional(),
  })
  .refine((v) => v.payload !== undefined, {
    message: 'البيانات المطلوب تشفيرها مفقودة.',
  });

export const SizeOptionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(100),
  price: z.number().min(0).max(50000),
  slicesOrDetail: z.string().trim().max(140).optional(),
});

export const MenuItemSchema = z.object({
  id: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(80),
  description: z.string().trim().max(600).default(''),
  image: z.string().trim().max(500000).default(''),
  rating: z.number().min(0).max(5).default(4.9),
  calories: z.number().min(0).max(15000).default(400),
  prepTime: z.string().trim().max(80).default('15 دقيقة'),
  defaultPrice: z.number().min(0).max(50000),
  discountPercent: z.number().min(0).max(90).optional(),
  available: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  orderCount: z.number().min(0).optional(),
  updatedAt: z.string().max(64).optional(),
  sizes: z.array(SizeOptionSchema).max(20).default([]),
});

export const CategorySchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(140),
  icon: z.string().trim().max(500000).default(''),
  subtitle: z.string().trim().max(300).optional(),
  image: z.string().trim().max(500000).optional(),
  sortOrder: z.number().int().min(0).max(500).optional(),
  visible: z.boolean().optional(),
  discountPercent: z.number().min(0).max(90).optional(),
  updatedAt: z.string().max(64).optional(),
});

export const OfferSchema = z.object({
  id: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(500).default(''),
  discountPercent: z.number().min(0).max(90),
  startDate: z.string().max(64).optional(),
  endDate: z.string().max(64).optional(),
  active: z.boolean(),
  targetType: z.enum(['all', 'category', 'items']),
  categoryId: z.string().max(80).nullable().optional(),
  itemIds: z.array(z.string().max(128)).max(250).optional(),
  bannerImage: z.string().max(500000).nullable().optional(),
  updatedAt: z.string().max(64).optional(),
});

export const HeroSlideConfigSchema = z.object({
  id: z.string().trim().min(1).max(100),
  image: z.string().trim().max(500000),
  badge: z.string().trim().max(80).default(''),
  headline: z.string().trim().max(180).default(''),
  subline: z.string().trim().max(320).default(''),
  targetCategoryId: z.string().max(80).nullable().optional(),
});

export const SiteSettingsSchema = z.object({
  heroTitle: z.string().trim().max(200),
  heroSubtitle: z.string().trim().max(600),
  heroImage: z.string().trim().max(500000),
  heroOfferEnabled: z.boolean(),
  heroOfferBadgeText: z.string().trim().max(100),
  heroSlides: z.array(HeroSlideConfigSchema).max(5).optional(),
  pickupTitle: z.string().trim().max(200),
  pickupDescription: z.string().trim().max(500),
  pickupTimeEstimate: z.string().trim().max(140),
  contactPhone: z.string().trim().max(60),
  secondaryPhone: z.string().trim().max(60),
  whatsappPhone: z.string().trim().max(60),
  address: z.string().trim().max(300),
  workingHours: z.string().trim().max(200),
  footerAbout: z.string().trim().max(500),
  updatedAt: z.string().max(64).optional(),
});

export const PricingSyncSchema = z.object({
  menuItems: z.array(MenuItemSchema).max(500).optional(),
  categories: z.array(CategorySchema).max(100).optional(),
  offers: z.array(OfferSchema).max(100).optional(),
  settings: SiteSettingsSchema.partial().optional(),
});

export function formatZodError(err: z.ZodError): string {
  const issue = err.issues[0];
  if (!issue) return 'البيانات المرسلة غير صالحة.';
  return issue.message || 'البيانات المرسلة غير مكتملة أو غير صالحة.';
}
