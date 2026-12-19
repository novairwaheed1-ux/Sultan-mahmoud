/**
 * Precision Dish Image Mapper for مطعم السلطان محمود السوري.
 * Resolves exact high-res dark-slate WebP imagery from /assets/aistudio/ for every menu item based on name and category.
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

  if (
    currentImage &&
    (currentImage.startsWith('/assets/aistudio/') ||
      currentImage.startsWith('data:') ||
      currentImage.startsWith('http'))
  ) {
    return currentImage;
  }

  // 1. Soft Drinks & Water
  if (normName.includes('مياه') || normName.includes('ماء')) {
    return '/dishes/drink_water.webp';
  }
  if (normName.includes('كولا') || normName.includes('بيبسي') || normName.includes('سبرايت') || normCat === 'drinks') {
    return '/dishes/drink_cola.webp';
  }

  // 2. Crepes
  if (normName.includes('كريب') || normCat === 'crepe') {
    if (normName.includes('بطاطس')) return '/assets/aistudio/Unknown-22_52fe2532.webp';
    if (normName.includes('هوت دوج')) return '/assets/aistudio/Unknown-20_0844dde9.webp';
    if (normName.includes('برجر') || normName.includes('كفتة') || normName.includes('لحم')) {
      return '/assets/aistudio/Unknown-21_df34013a.webp';
    }
    if (normName.includes('بانيه')) return '/assets/aistudio/Unknown-18_18532d89.webp';
    if (normName.includes('ميكس')) return '/assets/aistudio/Unknown-19_01a01c99.webp';
    if (normName.includes('فاهيتا')) return '/assets/aistudio/Unknown-17_1f662e2d.webp';
    if (normName.includes('زنجر')) return '/assets/aistudio/Unknown-16_fbcb0d0c.webp';
    if (normName.includes('كريسبي') || normName.includes('استربس')) return '/assets/aistudio/Unknown-15_a26735ca.webp';
    return '/assets/aistudio/Unknown-14_70521bd2.webp';
  }

  // 3. Fatta
  if (normName.includes('فتة') || normCat === 'fatta') {
    if (normName.includes('لحمة') || normName.includes('لحم')) return '/assets/aistudio/image_d2a270c70437_18ee4baf.webp';
    if (normName.includes('زنجر') || normName.includes('مكسيكي')) return '/assets/aistudio/image_33d5c920757c_8d5f3458.webp';
    return '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-4_7d3dc31c.webp';
  }

  // 4. Fateela Al-Sultan
  if (normName.includes('فتيلة') || normName.includes('قنابل') || normCat === 'fateela') {
    if (normName.includes('كبير') || normName.includes('12')) return '/assets/aistudio/Unknown-25_5159be2b.webp';
    if (normName.includes('وسط') || normName.includes('6')) return '/assets/aistudio/Unknown-24_58cf0b45.webp';
    return '/assets/aistudio/Unknown-23_9e5c2d97.webp';
  }

  // 5. Grilled Chicken & Charcoal Grills
  if (
    normCat === 'grilled-chicken' ||
    normName.includes('فرخة') ||
    normName.includes('ورك') ||
    normName.includes('صدر')
  ) {
    if (normName.includes('كاملة') || normName.startsWith('فرخة')) {
      return normCat === 'grill'
        ? '/assets/aistudio/image_6cd84fa99c3f_b9ef7f34.webp'
        : '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp';
    }
    if (normName.includes('دوبل ورك')) return '/assets/aistudio/image_6b47ac2bb453_058a82d5.webp';
    if (normName.includes('نص')) {
      return normCat === 'grill'
        ? '/assets/aistudio/image_bb92bb24c694_20691aad.webp'
        : '/assets/aistudio/Unknown-27_95613421.webp';
    }
    if (normName.includes('صدر')) return '/assets/aistudio/image_02134956c686_1a0ce899.webp';
    return normCat === 'grill'
      ? '/assets/aistudio/image_70062f779036_925c3c76.webp'
      : '/assets/aistudio/image_5cc216663078_b7e8cebe.webp';
  }

  if (normCat === 'grill') {
    if (normName.includes('كفتة')) return '/assets/aistudio/image_3ba98c8c6c67_14f15be7.webp';
    return '/assets/aistudio/image_e53b0404640d_dd517d3b.webp';
  }

  // 6. Broasted
  if (normCat === 'broasted' || normName.includes('بروستد')) {
    if (normName.includes('12')) return '/assets/aistudio/image_583e49948b3e_58cfe8ba.webp';
    if (normName.includes('8')) return '/assets/aistudio/image_e70877ea92bc_ac4416bc.webp';
    if (normName.includes('4')) return '/assets/aistudio/image_e296606526fc_c9e096cc.webp';
    return '/assets/aistudio/image_0c34e7411984_6f1359f7.webp';
  }

  // 7. Shawarma
  if (normCat === 'shawarma-weight' || normName.includes('بالوزن')) {
    if (normName.includes('لحم')) return '/assets/aistudio/image_575937ab5838_857e684c.webp';
    return '/assets/aistudio/image_0f3b9f5779c9_ec5a762d.webp';
  }
  if (normName.includes('فطيرة شاورما') || normName.includes('ماريا')) {
    return '/assets/aistudio/image_12df5fc77036_01ca1049.webp';
  }
  if (normCat === 'shawarma-meals' || normName.includes('شاورما عربي')) {
    if (normName.includes('عائلي')) return '/assets/aistudio/image_eb334857d017_d6af3d5e.webp';
    if (normName.includes('دوبل')) return '/assets/aistudio/image_6e7ae45e0004_5dbafc3d.webp';
    return '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-2_12c6af07.webp';
  }
  if (normName.includes('شاورما') || normCat === 'shawarma-sandwiches') {
    if (normName.includes('لحم')) return '/assets/aistudio/image_9f06c07f1566_c15f6590.webp';
    if (normName.includes('صاروخ')) return '/assets/aistudio/image_23a76cfc57ef_33634ce0.webp';
    if (normName.includes('فرنساوي')) return '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-10_76af5a4c.webp';
    return '/assets/aistudio/image_f667d057fabf_ac72f1ff.webp';
  }

  // 8. Western Meals
  if (normCat === 'western-meals') {
    if (normName.includes('كفتة لحمة')) return '/assets/aistudio/image_3ba98c8c6c67_14f15be7.webp';
    if (normName.includes('شيش') || normName.includes('كفتة فراخ')) return '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-8_f89c79e4.webp';
    if (normName.includes('سكالوب') || normName.includes('بانيه')) return '/assets/aistudio/image_7e2593ec94ba_3b98e7de.webp';
    if (normName.includes('فاهيتا لحمة')) return '/assets/aistudio/image_575937ab5838_857e684c.webp';
    if (normName.includes('فاهيتا')) return '/assets/aistudio/image_5911154cecb6_b57f94ed.webp';
    if (normName.includes('زنجر')) return '/assets/aistudio/image_cf34d207636a_23d3cb01.webp';
    return '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-6_726dbe61.webp';
  }

  // 9. Western & Potato Sandwiches
  if (normCat === 'western-sandwiches') {
    if (normName.includes('بطاطس') && (normName.includes('موزاريلا') || normName.includes('جبنة'))) {
      return '/assets/aistudio/image_85a3b02b01a1_2ce2561b.webp';
    }
    if (normName.includes('بطاطس') && normName.includes('فرنساوي')) return '/assets/aistudio/image_8f0ae3c5a1af_ea552e88.webp';
    if (normName.includes('بطاطس')) return '/assets/aistudio/image_972603d51a08_37fefbd1.webp';
    if (normName.includes('برجر فراخ')) return '/assets/aistudio/image_78e3e70ae7d4_452a6331.webp';
    if (normName.includes('برجر')) return '/assets/aistudio/image_ab0b0c953f51_b54aa0c3.webp';
    if (normName.includes('كفتة لحمة')) return '/assets/aistudio/image_6d950508111e_1f15a969.webp';
    if (normName.includes('كفتة')) return '/assets/aistudio/image_38a66bf8e515_62c02e10.webp';
    if (normName.includes('زنجر')) return '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-7_b082290f.webp';
    if (normName.includes('كريسبي')) return '/assets/aistudio/image_bbb81f01fa93_c51a48fc.webp';
    if (normName.includes('شيش')) return '/assets/aistudio/image_9860bc49e6a7_1b23733a.webp';
    if (normName.includes('مكسيكانو')) return '/assets/aistudio/image_f23e8074442c_269f3245.webp';
    if (normName.includes('فاهيتا لحمة')) return '/assets/aistudio/image_9f06c07f1566_c15f6590.webp';
    return '/assets/aistudio/image_a7b8ee14a4b2_4bc14e90.webp';
  }

  // 10. Appetizers
  if (normCat === 'appetizers') {
    if (normName.includes('بطاطس')) return '/assets/aistudio/image_8f0ae3c5a1af_ea552e88.webp';
    if (normName.includes('أرز') || normName.includes('ارز')) return '/assets/aistudio/image_769420cccdfb_0c992304.webp';
    if (normName.includes('كول سلو')) return '/assets/aistudio/image_f089de9f884a_77c0c1cb.webp';
    if (normName.includes('طحينة') || normName.includes('عيش')) return '/assets/aistudio/image_96e279dfe668_10e55d62.webp';
    return '/assets/aistudio/image_8f1c97db7d36_e6e678c8.webp';
  }

  return '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp';
}
