import type { Category, Offer, SiteSettings } from '../types.ts';

export const ADMIN_EMAIL = 'novairwaheed1@gmail.com';
export const DEFAULT_DELIVERY_FEE = 15;

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: 'grilled-chicken',
    name: 'فراخ شواية',
    subtitle: 'يقدم مع أرز بسمتي + بطاطس + مخلل + عيش سوري',
    icon: '/dishes/grill_chicken.webp',
    image: '/images/categories/grilled-chicken.webp',
    sortOrder: 1,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'broasted',
    name: 'فرايد شيكن وبروستد',
    subtitle: 'وجبات دجاج بروستد مقرمش بالخلطة السرية السورية',
    icon: '/dishes/meal_crispy.webp',
    image: '/images/categories/broasted.jpeg',
    sortOrder: 2,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'shawarma-meals',
    name: 'وجبات الشاورما السوري',
    subtitle: 'شاورما عربي سنجل ودوبل وعائلي وفطيرة شاورما',
    icon: '/dishes/sand_shawarma.webp',
    image: '/images/categories/syrian.jpeg',
    sortOrder: 3,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'shawarma-sandwiches',
    name: 'ساندوتشات الشاورما',
    subtitle: 'صاج وفرنساوي وصاروخ شاورما فراخ سوري',
    icon: '/dishes/sand_shawarma.webp',
    image: '/images/categories/syrian.jpeg',
    sortOrder: 4,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'fatta',
    name: 'فتة الشاورما',
    subtitle: 'فتة شاورما وفاهيتا ومكسيكي وزنجر وكريسبي',
    icon: '/dishes/dish_fatta.webp',
    image: '/images/categories/fatta.webp',
    sortOrder: 5,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'grill',
    name: 'المشويات على الفحم',
    subtitle: 'فراخ على الفحم وكفتة وطرب وكباب بلدي',
    icon: '/dishes/grill_mix.webp',
    image: '/images/categories/grill.jpeg',
    sortOrder: 6,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'western-sandwiches',
    name: 'ساندوتشات غربي',
    subtitle: 'زنجر وشيش ومكسيكانو وفاهيتا وبرجر وبطاطس سوري',
    icon: '/dishes/sand_zinger.webp',
    image: '/images/categories/western-sandwiches.jpeg',
    sortOrder: 7,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'western-meals',
    name: 'وجبات غربي',
    subtitle: 'كرسبي وزنجر وسكالوب وشيش طاووق وفاهيتا وكفتة',
    icon: '/dishes/meal_crispy.webp',
    image: '/images/categories/western-meals.webp',
    sortOrder: 8,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'crepe',
    name: 'الكريب',
    subtitle: 'كريب شاورما وزنجر وكريسبي وميكس فراخ وبطاطس',
    icon: '/dishes/crepe_strips.webp',
    image: '/images/categories/crepe.jpeg',
    sortOrder: 9,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'fateela',
    name: 'قنابل السلطان',
    subtitle: 'فتيلة السلطان • قطع كيزر شاورما محشوة + بطاطس + تومية',
    icon: '/dishes/sand_burger.webp',
    image: '/images/categories/fateela.jpeg',
    sortOrder: 10,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'shawarma-weight',
    name: 'شاورما بالوزن',
    subtitle: 'شاورما فراخ طازجة بالوزن ربع ونص وكيلو',
    icon: '/dishes/dish_tagine.webp',
    image: '/images/categories/syrian.jpeg',
    sortOrder: 11,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'appetizers',
    name: 'الإضافات والمقبلات',
    subtitle: 'تومية سوري وطحينة وكول سلو وباكت بطاطس وأرز بسمتي',
    icon: '/dishes/sand_fries.webp',
    image: '/images/categories/additions.webp',
    sortOrder: 12,
    visible: true,
    discountPercent: 0,
  },
  {
    id: 'drinks',
    name: 'المشروبات',
    subtitle: 'كوكاكولا مثلجة ومياه معدنية',
    icon: '/dishes/drink_cola.webp',
    image: '/images/categories/additions.webp',
    sortOrder: 13,
    visible: true,
    discountPercent: 0,
  },
];

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  heroTitle: 'أصل المذاق السوري الأصيل',
  heroSubtitle:
    'نقدم لكم أشهى المشويات على الفحم، الشاورما السورية الأصلية، الفراخ الشواية، البروستد المقرمش، الكريب والوجبات الغربية الطازجة يومياً في قلب ديروط.',
  heroImage: '/images/hero-main.jpeg',
  heroOfferEnabled: false,
  heroOfferBadgeText: 'عروض خاصة متاحة الآن',
  pickupTitle: 'اطلب الآن واستلم من المطعم بدون انتظار',
  pickupDescription:
    'وفّر وقتك ورسوم التوصيل! اطلب وجبتك أونلاين واستلمها ساخنة وطازجة مباشرة من شباك الاستلام السريع في فرع ديروط.',
  pickupTimeEstimate: 'جاهز للاستلام خلال 15 - 20 دقيقة',
  contactPhone: '01097646318',
  secondaryPhone: '01284423494',
  whatsappPhone: '201284423494',
  address: 'ديروط - ميدان أبو جيل - أسيوط',
  workingHours: 'يومياً من 4:00 صباحاً حتى 1:00 صباحاً (مغلق من 1:00 حتى 4:00 فجراً)',
  footerAbout:
    'مطعم السلطان محمود السوري — مذاق شامي أصيل وجودة عالية في اختيار اللحوم والدواجن الطازجة يومياً.',
};

export const DEFAULT_OFFERS: Offer[] = [];

export const WHY_CHOOSE_US_ITEMS = [
  {
    id: 'fresh',
    title: 'جودة طازجة يومياً',
    description:
      'نستخدم دواجن ولحوماً طازجة يومياً مع توابل شامية أصلية وتحضير فوري عند كل طلب.',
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
      'ادفع نقداً أو بالمحافظ الإلكترونية أو البطاقات البنكية مع متابعة حية لحالة طلبك لحظة بلحظة.',
  },
];
