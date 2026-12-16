/**
 * Precision Dish Image Mapper for مطعم السلطان محمود السوري.
 * Resolves exact transparent WebP imagery for every menu item based on name and category.
 */

export function normalizeArabic(text: string): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/[أإآء]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, ' ')
    .trim();
}

export function resolveDishImage(name: string, category: string = '', currentImage?: string): string {
  const normName = normalizeArabic(name);
  const normCat = (category || '').toLowerCase().trim();

  // 1. Soft Drinks & Water
  if (normName.includes('مياه') || normName.includes('ماء')) {
    return '/dishes/drink_water.webp';
  }
  if (normName.includes('كولا') || normName.includes('بيبسي') || normName.includes('سبرايت') || normCat === 'drinks') {
    return '/dishes/drink_cola.webp';
  }

  // 2. Crepes
  if (normName.includes('كريب') || normCat === 'crepe') {
    if (normName.includes('بطاطس')) return '/dishes/crepe_fries.webp';
    if (normName.includes('هوت دوج')) return '/dishes/crepe_meat.webp';
    if (normName.includes('برجر') || normName.includes('كفتة') || normName.includes('لحم')) {
      return '/dishes/crepe_mix_meat.webp';
    }
    if (normName.includes('شاورما') || normName.includes('فاهيتا') || normName.includes('ميكس')) {
      return '/dishes/crepe_mix_chicken.webp';
    }
    return '/dishes/crepe_strips.webp';
  }

  // 3. Fatta
  if (normName.includes('فتة') || normCat === 'fatta') {
    return '/dishes/dish_fatta.webp';
  }

  // 4. Fateela Al-Sultan
  if (normName.includes('فتيلة') || normCat === 'fateela') {
    return '/dishes/sand_burger.webp';
  }

  // 5. Grilled Chicken & Charcoal Grills
  if (
    normCat === 'grilled-chicken' ||
    normName.includes('فرخة') ||
    normName.includes('ورك') ||
    normName.includes('صدر')
  ) {
    return '/dishes/grill_chicken.webp';
  }
  if (normCat === 'grill') {
    if (normName.includes('كفتة')) return '/dishes/grill_kofta.webp';
    if (normName.includes('طرب')) return '/dishes/grill_mix.webp';
    if (normName.includes('كباب')) return '/dishes/grill_kebab.webp';
    return '/dishes/grill_mix.webp';
  }

  // 6. Broasted & Crispy Meals
  if (normCat === 'broasted' || normName.includes('بروستد')) {
    return '/dishes/meal_crispy.webp';
  }

  // 7. Shawarma
  if (normCat === 'shawarma-weight' || normName.includes('بالوزن')) {
    return '/dishes/dish_tagine.webp';
  }
  if (normName.includes('فطيرة شاورما')) {
    return '/dishes/hawawshi.webp';
  }
  if (normName.includes('شاورما') || normCat === 'shawarma-meals' || normCat === 'shawarma-sandwiches') {
    return '/dishes/sand_shawarma.webp';
  }

  // 8. Western Meals
  if (normCat === 'western-meals') {
    if (normName.includes('كفتة')) return '/dishes/grill_kofta.webp';
    if (normName.includes('شيش') || normName.includes('فاهيتا فراخ')) return '/dishes/grill_chicken.webp';
    if (normName.includes('فاهيتا لحمة')) return '/dishes/grill_mix.webp';
    return '/dishes/meal_crispy.webp';
  }

  // 9. Western & Potato Sandwiches
  if (normCat === 'western-sandwiches') {
    if (normName.includes('بطاطس')) return '/dishes/sand_fries.webp';
    if (normName.includes('برجر')) return '/dishes/sand_burger.webp';
    if (normName.includes('كفتة')) return '/dishes/sand_kofta.webp';
    if (normName.includes('زنجر') || normName.includes('كريسبي')) return '/dishes/sand_zinger.webp';
    return '/dishes/sand_fajita.webp';
  }

  // 10. Appetizers
  if (normCat === 'appetizers') {
    if (normName.includes('بطاطس')) return '/dishes/sand_fries.webp';
    if (normName.includes('عيش')) return '/dishes/hawawshi.webp';
    if (normName.includes('طحينة') || normName.includes('مخلل')) return '/dishes/dish_tagine.webp';
    return '/dishes/dish_fatta.webp';
  }

  if (currentImage && currentImage.startsWith('/dishes/') && currentImage.endsWith('.webp')) {
    return currentImage;
  }

  return '/dishes/grill_chicken.webp';
}
