export const DISH_IMAGE_PATHS = {
  shawarmaRoll: '/assets/aistudio/image_f667d057fabf_ac72f1ff.webp',
  arabicMeals: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-2_12c6af07.webp',
  fatteh: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-4_7d3dc31c.webp',
  broasted: '/assets/aistudio/image_0c34e7411984_6f1359f7.webp',
  grilledChicken: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp',
  charcoalGrill: '/assets/aistudio/image_e53b0404640d_dd517d3b.webp',
  westernSandwich: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-7_b082290f.webp',
  westernMeals: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-6_726dbe61.webp',
  crepe: '/assets/aistudio/Unknown-14_70521bd2.webp',
  hawawshi: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-8_f3bfed39.webp',
  tagen: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-9_bcff70d6.webp',
  appetizers: '/assets/aistudio/image_8f1c97db7d36_e6e678c8.webp',
  fries: '/assets/aistudio/image_8f0ae3c5a1af_ea552e88.webp',
  fateela: '/assets/aistudio/Unknown-24_58cf0b45.webp',
  weight: '/assets/aistudio/image_0f3b9f5779c9_ec5a762d.webp',
  cola: '/dishes/drink_cola.webp',
  water: '/dishes/drink_water.webp',
} as const;

export function resolveDishImage(name: string, category: string, customImage?: string): string {
  if (customImage && (customImage.startsWith('data:') || customImage.startsWith('http'))) {
    return customImage;
  }
  if (customImage && customImage.startsWith('/assets/aistudio/')) {
    return customImage;
  }

  const lower = (name || '').toLowerCase();

  if (lower.includes('مياه')) return DISH_IMAGE_PATHS.water;
  if (lower.includes('كولا') || lower.includes('بيبسي') || category === 'drinks') {
    return DISH_IMAGE_PATHS.cola;
  }

  if (lower.includes('شواية')) return DISH_IMAGE_PATHS.grilledChicken;
  if (lower.includes('بروستد') || category === 'broasted') return DISH_IMAGE_PATHS.broasted;
  if (lower.includes('حواوشي')) return DISH_IMAGE_PATHS.hawawshi;
  if (lower.includes('كباب') || lower.includes('كفتة') || lower.includes('طرب') || lower.includes('ميكس جريل') || category === 'grill') {
    return DISH_IMAGE_PATHS.charcoalGrill;
  }
  if (lower.includes('فتة') || category === 'fatta') return DISH_IMAGE_PATHS.fatteh;
  if (lower.includes('كريب') || category === 'crepe') return DISH_IMAGE_PATHS.crepe;
  if (lower.includes('فتيلة') || lower.includes('قنابل') || category === 'fateela') {
    return DISH_IMAGE_PATHS.fateela;
  }
  if (lower.includes('بطاطس')) return DISH_IMAGE_PATHS.fries;
  if (lower.includes('بالوزن') || category === 'shawarma-weight') return DISH_IMAGE_PATHS.weight;
  if (lower.includes('وجبة شاورما') || lower.includes('عربي') || lower.includes('فطيرة') || lower.includes('ماريا') || category === 'shawarma-meals') {
    return DISH_IMAGE_PATHS.arabicMeals;
  }
  if (lower.includes('شاورما') || category === 'shawarma-sandwiches') {
    return DISH_IMAGE_PATHS.shawarmaRoll;
  }
  if (category === 'western-meals') return DISH_IMAGE_PATHS.westernMeals;
  if (category === 'western-sandwiches') return DISH_IMAGE_PATHS.westernSandwich;
  if (category === 'appetizers') return DISH_IMAGE_PATHS.appetizers;

  return DISH_IMAGE_PATHS.shawarmaRoll;
}
