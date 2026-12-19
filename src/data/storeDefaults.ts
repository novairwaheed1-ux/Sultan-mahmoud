import type { Category, Offer, SiteSettings } from '../types.ts';

export const ADMIN_EMAIL = 'novairwaheed1@gmail.com';
export const DEFAULT_DELIVERY_FEE = 15;

export const HERO_BANNER_IMAGES = {
  shawarma: '/images/hero/hero_shawarma_crimson_1797525872732.jpg',
  roastedChicken: '/images/hero/hero_roasted_chicken_crimson_1797525871964.jpg',
  broasted: '/images/hero/hero_broasted_crimson_1797525872878.jpg',
  charcoalGrill: '/images/hero/hero_charcoal_grill_crimson_1797525874570.jpg',
  fattaCrepe: '/images/hero/hero_fatta_crepe_crimson_1797525871951.jpg',
} as const;

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: 'grilled-chicken',
    name: 'فراخ شواية',
    subtitle: 'يقدم مع أرز بسمتي + بطاطس + مخلل + عيش سوري',
    icon: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp',
    image: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp',
    sortOrder: 1,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'broasted',
    name: 'فرايد شيكن وبروستد',
    subtitle: 'وجبات دجاج بروستد مقرمش بالخلطة السرية السورية',
    icon: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-5_086a51ee.webp',
    image: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-5_086a51ee.webp',
    sortOrder: 2,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'shawarma-meals',
    name: 'وجبات الشاورما السوري',
    subtitle: 'شاورما عربي سنجل ودوبل وعائلي وفطيرة شاورما',
    icon: '/assets/aistudio/Unknown-13_180cecda.webp',
    image: '/assets/aistudio/Unknown-13_180cecda.webp',
    sortOrder: 3,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'shawarma-sandwiches',
    name: 'ساندوتشات الشاورما',
    subtitle: 'صاج وفرنساوي وصاروخ شاورما فراخ سوري',
    icon: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-3_9a77a2dd.webp',
    image: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-3_9a77a2dd.webp',
    sortOrder: 4,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'fatta',
    name: 'فتة الشاورما',
    subtitle: 'فتة شاورما وفاهيتا ومكسيكي وزنجر وكريسبي',
    icon: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-4_7d3dc31c.webp',
    image: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-4_7d3dc31c.webp',
    sortOrder: 5,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'grill',
    name: 'المشويات على الفحم',
    subtitle: 'فراخ على الفحم وكفتة وطرب وكباب بلدي',
    icon: '/assets/aistudio/image_e53b0404640d_dd517d3b.webp',
    image: '/assets/aistudio/image_e53b0404640d_dd517d3b.webp',
    sortOrder: 6,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'western-sandwiches',
    name: 'ساندوتشات غربي',
    subtitle: 'زنجر وشيش ومكسيكانو وفاهيتا وبرجر وبطاطس سوري',
    icon: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-7_b082290f.webp',
    image: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-7_b082290f.webp',
    sortOrder: 7,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'western-meals',
    name: 'وجبات غربي',
    subtitle: 'كرسبي وزنجر وسكالوب وشيش طاووق وفاهيتا وكفتة',
    icon: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-6_726dbe61.webp',
    image: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-6_726dbe61.webp',
    sortOrder: 8,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'crepe',
    name: 'الكريب',
    subtitle: 'كريب شاورما وزنجر وكريسبي وميكس فراخ وبطاطس',
    icon: '/assets/aistudio/Unknown-14_70521bd2.webp',
    image: '/assets/aistudio/Unknown-14_70521bd2.webp',
    sortOrder: 9,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'fateela',
    name: 'قنابل السلطان',
    subtitle: 'فتيلة السلطان • قطع كيزر شاورما محشوة + بطاطس + تومية',
    icon: '/assets/aistudio/Unknown-24_58cf0b45.webp',
    image: '/assets/aistudio/Unknown-24_58cf0b45.webp',
    sortOrder: 10,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'shawarma-weight',
    name: 'شاورما بالوزن',
    subtitle: 'شاورما فراخ طازجة بالوزن ربع ونص وكيلو',
    icon: '/assets/aistudio/Unknown-12_694dfbcf.webp',
    image: '/assets/aistudio/Unknown-12_694dfbcf.webp',
    sortOrder: 11,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'appetizers',
    name: 'الإضافات والمقبلات',
    subtitle: 'تومية سوري وطحينة وكول سلو وباكت بطاطس وأرز بسمتي',
    icon: '/assets/aistudio/image_8f1c97db7d36_e6e678c8.webp',
    image: '/assets/aistudio/image_8f1c97db7d36_e6e678c8.webp',
    sortOrder: 12,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'drinks',
    name: 'المشروبات',
    subtitle: 'كوكاكولا مثلجة ومياه معدنية',
    icon: '/dishes/drink_cola.webp',
    image: '/dishes/drink_cola.webp',
    sortOrder: 13,
    visible: true,
    discountPercent: 0,
  },
];

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  heroTitle: 'خصم 20% على أي ساندوتش شاورما',
  heroSubtitle:
    'استمتع بأشهى ساندوتشات الشاورما السوري والمشويات على الفحم، الفراخ الشواية، البروستد المقرمش، الكريب والوجبات الغربية الطازجة في قلب ديروط.',
  heroImage: HERO_BANNER_IMAGES.shawarma,
  heroOfferEnabled: false,
  heroOfferBadgeText: 'أقسام السلطان',
  pickupTitle: 'اطلب الآن واستلم من المطعم بدون انتظار',
  pickupDescription:
    'وفّر وقتك ورسوم التوصيل! اطلب وجبتك أونلاين واستلمها ساخنة وطازجة مباشرة من شباك الاستلام السريع في فرع ديروط.',
  pickupTimeEstimate: 'جاهز للاستلام خلال 15 - 20 دقيقة',
  contactPhone: '01097646318',
  secondaryPhone: '',
  whatsappPhone: '201097646318',
  address: 'ديروط - ميدان أبو جيل - أسيوط',
  workingHours: 'من 4:00 صباحاً حتى 1:00 صباحاً (مغلق من 1:00 حتى 4:00 فجراً)',
  footerAbout:
    'مطعم السلطان محمود السوري — مذاق شامي أصيل وجودة عالية في اختيار اللحوم والدواجن الطازجة.',
};

export const DEFAULT_OFFERS: Offer[] = [];

export const WHY_CHOOSE_US_ITEMS = [
  {
    id: 'fresh',
    title: 'جودة طازجة باستمرار',
    description:
      'نستخدم دواجن ولحوماً طازجة مع توابل شامية أصلية وتحضير فوري عند كل طلب.',
  },
  {
    id: 'syrian-chef',
    title: 'خبرة الشيفات السوريين',
    description:
      'وصفة الشاورما والفراخ المشوية والتومية السورية محضّرة بأيدي شيفات متخصصين في المطبخ الشامي.',
  },
  {
    id: 'fast-delivery',
    title: 'توصيل ساخن أو استلام فوري',
    description:
      'اختر التوصيل السريع لباب منزلك في ديروط أو الاستلام المباشر من الفرع بدون أي رسوم إضافية.',
  },
  {
    id: 'secure-pay',
    title: 'دفع مرن وتتبع مباشر',
    description:
      'ادفع نقداً عند الاستلام أو عبر التحويل وإرفاق إيصال الدفع مع متابعة حية لحالة طلبك.',
  },
];
