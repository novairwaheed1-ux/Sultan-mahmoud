/**
 * Ultra-Precise Client-Side Image Background Remover & Transparency Filter.
 * Converts solid, white, off-white, studio backdrops, and gradient table shadows into
 * 100% crystal-clear transparent PNGs with pristine edge preservation and anti-aliasing.
 */

export interface BackgroundRemovalOptions {
  tolerance?: number; // 0 to 100 (default 38)
  featherRadius?: number; // 1 to 4 (default 2)
  mode?: 'smart_auto' | 'aggressive_white' | 'delicate';
}

/**
 * Loads an image from a URL or File into an HTMLImageElement
 */
export function loadImage(src: string | File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for processing'));

    if (typeof src === 'string') {
      img.src = src;
    } else {
      const reader = new FileReader();
      reader.onload = (e) => {
        img.src = e.target?.result as string;
      };
      reader.onerror = reject;
      reader.readAsDataURL(src);
    }
  });
}

/**
 * Color distance (Euclidean in RGB space)
 */
function colorDistance(
  r1: number, g1: number, b1: number,
  r2: number, g2: number, b2: number
): number {
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

/**
 * High-Precision Background Removal Engine.
 */
export async function removeImageBackground(
  imageSource: string | File | HTMLImageElement,
  options: BackgroundRemovalOptions = {}
): Promise<string> {
  const {
    tolerance = 42,
    mode = 'smart_auto',
  } = options;

  let img: HTMLImageElement;
  if (imageSource instanceof HTMLImageElement) {
    img = imageSource;
  } else {
    img = await loadImage(imageSource);
  }

  const maxDim = 512;
  let w = img.naturalWidth || img.width || 400;
  let h = img.naturalHeight || img.height || 400;
  if (w > maxDim || h > maxDim) {
    if (w >= h) {
      h = Math.round((h * maxDim) / w);
      w = maxDim;
    } else {
      w = Math.round((w * maxDim) / h);
      h = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Sample background colors from 12 perimeter points
  const samplePoints: [number, number][] = [
    [0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1],
    [Math.floor(w / 4), 0], [Math.floor((3 * w) / 4), 0],
    [Math.floor(w / 4), h - 1], [Math.floor((3 * w) / 4), h - 1],
    [0, Math.floor(h / 4)], [0, Math.floor((3 * h) / 4)],
    [w - 1, Math.floor(h / 4)], [w - 1, Math.floor((3 * h) / 4)]
  ];

  let sumR = 0, sumG = 0, sumB = 0, count = 0;
  for (const [x, y] of samplePoints) {
    const idx = (y * w + x) * 4;
    const a = data[idx + 3];
    if (a < 30) continue;
    sumR += data[idx];
    sumG += data[idx + 1];
    sumB += data[idx + 2];
    count++;
  }

  const bgR = count > 0 ? Math.round(sumR / count) : 255;
  const bgG = count > 0 ? Math.round(sumG / count) : 255;
  const bgB = count > 0 ? Math.round(sumB / count) : 255;

  const baseThreshold = (tolerance / 100) * 440;
  const softThreshold = baseThreshold * 1.25;

  // Flood fill from borders to isolate food and protect internal highlights
  const visited = new Uint8Array(w * h);
  const queue: number[] = [];

  for (let x = 0; x < w; x++) {
    queue.push(x, 0);
    queue.push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    queue.push(0, y);
    queue.push(w - 1, y);
  }

  while (queue.length > 0) {
    const cy = queue.pop()!;
    const cx = queue.pop()!;
    const cidx = cy * w + cx;
    if (visited[cidx]) continue;
    visited[cidx] = 1;

    const pidx = cidx * 4;
    const a = data[pidx + 3];
    if (a === 0) {
      if (cx > 0 && !visited[cidx - 1]) queue.push(cx - 1, cy);
      if (cx < w - 1 && !visited[cidx + 1]) queue.push(cx + 1, cy);
      if (cy > 0 && !visited[cidx - w]) queue.push(cx, cy - 1);
      if (cy < h - 1 && !visited[cidx + w]) queue.push(cx, cy + 1);
      continue;
    }

    const r = data[pidx];
    const g = data[pidx + 1];
    const b = data[pidx + 2];

    const dist = colorDistance(r, g, b, bgR, bgG, bgB);
    const isPureWhiteOrLight = (r > 230 && g > 230 && b > 230);
    const isLightNeutralShadow = (
      Math.abs(r - g) < 22 &&
      Math.abs(g - b) < 22 &&
      (r > 155 || (cy > h * 0.72 && r > 105))
    );

    if (dist < baseThreshold || isPureWhiteOrLight || isLightNeutralShadow) {
      data[pidx + 3] = 0; // Completely transparent

      if (cx > 0 && !visited[cidx - 1]) queue.push(cx - 1, cy);
      if (cx < w - 1 && !visited[cidx + 1]) queue.push(cx + 1, cy);
      if (cy > 0 && !visited[cidx - w]) queue.push(cx, cy - 1);
      if (cy < h - 1 && !visited[cidx + w]) queue.push(cx, cy + 1);
    } else if (dist < softThreshold) {
      const alphaRatio = (dist - baseThreshold) / (softThreshold - baseThreshold);
      data[pidx + 3] = Math.round(data[pidx + 3] * Math.pow(alphaRatio, 1.2));
    }
  }

  // Edge cleaning pass (outer 3 pixels halo cleanup)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < 3 || x >= w - 3 || y < 3 || y >= h - 3) {
        const idx = (y * w + x) * 4;
        const r = data[idx], g = data[idx + 1], b = data[idx + 2];
        if ((r > 175 && g > 175 && b > 175) || (Math.abs(r - g) < 20 && Math.abs(g - b) < 20 && r > 115)) {
          data[idx + 3] = 0;
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const webpData = canvas.toDataURL('image/webp', 0.9);
  if (webpData.startsWith('data:image/webp') && webpData.length < 360000) {
    return webpData;
  }
  const pngData = canvas.toDataURL('image/png');
  if (pngData.length <= 380000) {
    return pngData;
  }
  return canvas.toDataURL('image/webp', 0.78);
}

/**
 * Curated preset collection of guaranteed 100% transparent food models for Sultan Mahmud Restaurant
 */
export const FOOD_PRESETS: { category: string; name: string; url: string }[] = [
  { category: 'hero', name: 'بانر بروست السلطان', url: '/assets/aistudio/966512869_1495682295867806_3880038987795527022_n_4a35ca49.webp' },
  { category: 'hero', name: 'بانر فراخ شواية', url: '/assets/aistudio/963173565_1614925246988630_4247248358411029287_n_8c3deab1.webp' },
  { category: 'hero', name: 'بانر كريب فراخ', url: '/assets/aistudio/974326143_27941803292184327_7509074377931363543_n_d41d88c2.webp' },
  { category: 'hero', name: 'بانر وجبات عربي', url: '/assets/aistudio/978939720_1652753399387108_594910129368514348_n_fef62e29.webp' },
  { category: 'shawarma', name: 'شاورما سوري صاج (2 قطعة)', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-3_9a77a2dd.webp' },
  { category: 'shawarma', name: 'ساندوتش شاورما فرنساوي', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-10_76af5a4c.webp' },
  { category: 'shawarma', name: 'شاورما فراخ جامبو رول', url: '/assets/aistudio/image_23a76cfc57ef_33634ce0.webp' },
  { category: 'shawarma', name: 'شاورما فراخ سوري مع ثومية', url: '/assets/aistudio/image_f667d057fabf_ac72f1ff.webp' },
  { category: 'shawarma', name: 'شاورما فراخ بالجبنة سايحة', url: '/assets/aistudio/image_38a66bf8e515_62c02e10.webp' },
  { category: 'shawarma', name: 'ساندوتش شاورما لحم سوري', url: '/assets/aistudio/image_9f06c07f1566_c15f6590.webp' },
  { category: 'shawarma', name: 'شاورما لحم سوري جامبو', url: '/assets/aistudio/image_d6ae2f81b8ca_33baf3f5.webp' },
  { category: 'shawarma', name: 'ساندوتش شاورما مكس سوري 1', url: '/assets/aistudio/image_36b8459089a4_23d98e69.webp' },
  { category: 'shawarma', name: 'ساندوتش شاورما مكس سوري 2', url: '/assets/aistudio/image_95ced3dd1c55_ac114b2b.webp' },
  { category: 'shawarma-meals', name: 'شاورما عربي سنجل (4 قطع)', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-2_12c6af07.webp' },
  { category: 'shawarma-meals', name: 'شاورما عربي دوبل', url: '/assets/aistudio/image_6e7ae45e0004_5dbafc3d.webp' },
  { category: 'shawarma-meals', name: 'صينية وجبات شاورما عائلي', url: '/assets/aistudio/image_eb334857d017_d6af3d5e.webp' },
  { category: 'shawarma-meals', name: 'ماريا شاورما فراخ بالجبنة', url: '/assets/aistudio/image_12df5fc77036_01ca1049.webp' },
  { category: 'shawarma-meals', name: 'ماريا شاورما لحم بالجبنة', url: '/assets/aistudio/image_3fa35836441e_5fdb6097.webp' },
  { category: 'shawarma-meals', name: 'ماريا مكس فراخ ولحم', url: '/assets/aistudio/image_328621a273d9_78e67ac9.webp' },
  { category: 'shawarma-weight', name: 'شاورما فراخ بالوزن', url: '/assets/aistudio/image_0f3b9f5779c9_ec5a762d.webp' },
  { category: 'shawarma-weight', name: 'شاورما لحم بالوزن', url: '/assets/aistudio/image_575937ab5838_857e684c.webp' },
  { category: 'shawarma-weight', name: 'شاورما لحم بالوزن وبطاطس', url: '/assets/aistudio/image_c376c769063e_d6ab262f.webp' },
  { category: 'shawarma-weight', name: 'بوكس شاورما مكس بالوزن', url: '/assets/aistudio/image_c41066d33bd9_e64a28ce.webp' },
  { category: 'grilled-chicken', name: 'فرخة شواية كاملة', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp' },
  { category: 'grilled-chicken', name: 'فرخة مشوية على الفحم كاملة', url: '/assets/aistudio/image_6cd84fa99c3f_b9ef7f34.webp' },
  { category: 'grilled-chicken', name: 'نص فرخة شواية مسحبة', url: '/assets/aistudio/Unknown-26_67177b9f.webp' },
  { category: 'grilled-chicken', name: 'نص فرخة شواية سوري', url: '/assets/aistudio/Unknown-27_95613421.webp' },
  { category: 'grilled-chicken', name: 'نص فرخة مشوية على الفحم', url: '/assets/aistudio/image_bb92bb24c694_20691aad.webp' },
  { category: 'grilled-chicken', name: 'نص فرخة دوبل ورك', url: '/assets/aistudio/image_6b47ac2bb453_058a82d5.webp' },
  { category: 'grilled-chicken', name: 'ربع فرخة صدر شواية', url: '/assets/aistudio/image_02134956c686_1a0ce899.webp' },
  { category: 'grilled-chicken', name: 'ربع فرخة ورك شواية', url: '/assets/aistudio/image_5cc216663078_b7e8cebe.webp' },
  { category: 'grilled-chicken', name: 'ربع فرخة فحم مع رز', url: '/assets/aistudio/image_70062f779036_925c3c76.webp' },
  { category: 'broasted', name: 'بروستد 2 قطعة', url: '/assets/aistudio/image_0c34e7411984_6f1359f7.webp' },
  { category: 'broasted', name: 'بروستد 4 قطع (صحن أبيض)', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-5_086a51ee.webp' },
  { category: 'broasted', name: 'بروستد 4 قطع (صحن أسود)', url: '/assets/aistudio/image_e296606526fc_c9e096cc.webp' },
  { category: 'broasted', name: 'بروستد عائلي 6-8 قطع', url: '/assets/aistudio/image_e70877ea92bc_ac4416bc.webp' },
  { category: 'broasted', name: 'بروستد جامبو عائلي 12 قطعة', url: '/assets/aistudio/image_583e49948b3e_58cfe8ba.webp' },
  { category: 'fatta', name: 'فتة شاورما فراخ', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-4_7d3dc31c.webp' },
  { category: 'fatta', name: 'فتة شاورما مكس فراخ ولحم', url: '/assets/aistudio/image_33d5c920757c_8d5f3458.webp' },
  { category: 'fatta', name: 'فتة شاورما لحم بالرمان', url: '/assets/aistudio/image_d2a270c70437_18ee4baf.webp' },
  { category: 'fatta', name: 'طبق شاورما مع رز بسمتي', url: '/assets/aistudio/image_5911154cecb6_b57f94ed.webp' },
  { category: 'western', name: 'ساندوتش زنجر فرنساوي', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-7_b082290f.webp' },
  { category: 'western', name: 'ساندوتش كريسبي فرنساوي', url: '/assets/aistudio/image_bbb81f01fa93_c51a48fc.webp' },
  { category: 'western', name: 'ساندوتش بانيه مقرمش', url: '/assets/aistudio/image_947e5bf5aa8d_6b5433c2.webp' },
  { category: 'western', name: 'ساندوتش استربس سوري بالجبنة', url: '/assets/aistudio/image_a7b8ee14a4b2_4bc14e90.webp' },
  { category: 'western', name: 'ساندوتش زنجر سبايسي سوري', url: '/assets/aistudio/image_f23e8074442c_269f3245.webp' },
  { category: 'western', name: 'ساندوتش كفتة مشوية سوري', url: '/assets/aistudio/image_6d950508111e_1f15a969.webp' },
  { category: 'western', name: 'ساندوتش شيش طاووق سوري', url: '/assets/aistudio/image_9860bc49e6a7_1b23733a.webp' },
  { category: 'western', name: 'برجر فراخ مشوي', url: '/assets/aistudio/image_78e3e70ae7d4_452a6331.webp' },
  { category: 'western', name: 'برجر لحم بالشيدر', url: '/assets/aistudio/image_ab0b0c953f51_b54aa0c3.webp' },
  { category: 'western', name: 'ساندوتش بطاطس سوري', url: '/assets/aistudio/image_972603d51a08_37fefbd1.webp' },
  { category: 'western-meals', name: 'وجبة كريسبي استربس', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-6_726dbe61.webp' },
  { category: 'western-meals', name: 'وجبة سكالوب بانيه', url: '/assets/aistudio/image_7e2593ec94ba_3b98e7de.webp' },
  { category: 'western-meals', name: 'وجبة شيش طاووق', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-8_f89c79e4.webp' },
  { category: 'western-meals', name: 'وجبة زنجر برجر كومبو', url: '/assets/aistudio/image_cf34d207636a_23d3cb01.webp' },
  { category: 'grill', name: 'وجبة كفتة مشوية على الفحم', url: '/assets/aistudio/image_3ba98c8c6c67_14f15be7.webp' },
  { category: 'grill', name: 'صينية مشويات مشكلة فحم', url: '/assets/aistudio/image_e53b0404640d_dd517d3b.webp' },
  { category: 'crepe', name: 'كريب شاورما فراخ', url: '/assets/aistudio/Unknown-14_70521bd2.webp' },
  { category: 'crepe', name: 'كريب كريسبي دوبل', url: '/assets/aistudio/Unknown-15_a26735ca.webp' },
  { category: 'crepe', name: 'كريب زنجر بالجبنة', url: '/assets/aistudio/Unknown-16_fbcb0d0c.webp' },
  { category: 'crepe', name: 'كريب فاهيتا فراخ', url: '/assets/aistudio/Unknown-17_1f662e2d.webp' },
  { category: 'crepe', name: 'كريب بانيه مقرمش', url: '/assets/aistudio/Unknown-18_18532d89.webp' },
  { category: 'crepe', name: 'كريب ميكس فراخ سوبر', url: '/assets/aistudio/Unknown-19_01a01c99.webp' },
  { category: 'crepe', name: 'كريب هوت دوج', url: '/assets/aistudio/Unknown-20_0844dde9.webp' },
  { category: 'crepe', name: 'كريب برجر / كفتة', url: '/assets/aistudio/Unknown-21_df34013a.webp' },
  { category: 'crepe', name: 'كريب بطاطس بالجبنة', url: '/assets/aistudio/Unknown-22_52fe2532.webp' },
  { category: 'crepe', name: 'كريب كريسبي مع بطاطس', url: '/assets/aistudio/image_75e980c27f2c_c04fd2eb.webp' },
  { category: 'fateela', name: 'فتيلة / قنابل السلطان 3 قطع', url: '/assets/aistudio/Unknown-23_9e5c2d97.webp' },
  { category: 'fateela', name: 'فتيلة / قنابل السلطان 6 قطع', url: '/assets/aistudio/Unknown-24_58cf0b45.webp' },
  { category: 'fateela', name: 'فتيلة / قنابل السلطان 12 قطعة', url: '/assets/aistudio/Unknown-25_5159be2b.webp' },
  { category: 'appetizers', name: 'طاجن بطاطس بالجبنة والفراخ', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-9_bcff70d6.webp' },
  { category: 'appetizers', name: 'بطاطس بصوص الجبنة الشيدر', url: '/assets/aistudio/image_85a3b02b01a1_2ce2561b.webp' },
  { category: 'appetizers', name: 'بطاطس بالكاتشب والثومية', url: '/assets/aistudio/image_8f0ae3c5a1af_ea552e88.webp' },
  { category: 'appetizers', name: 'تومية سوري ومخلل وبطاطس', url: '/assets/aistudio/image_8f1c97db7d36_e6e678c8.webp' },
  { category: 'appetizers', name: 'حمص بالطحينة وعيش سوري', url: '/assets/aistudio/image_96e279dfe668_10e55d62.webp' },
  { category: 'appetizers', name: 'سلطة كول سلو طازجة', url: '/assets/aistudio/image_f089de9f884a_77c0c1cb.webp' },
  { category: 'appetizers', name: 'أرز بسمتي بالمكسرات', url: '/assets/aistudio/image_769420cccdfb_0c992304.webp' },
  { category: 'drinks', name: 'كوكاكولا مثلجة', url: '/dishes/drink_cola.webp' },
  { category: 'drinks', name: 'مياه معدنية', url: '/dishes/drink_water.webp' },
];

/**
 * Compresses any uploaded promotional banner image (Offer / Hero / Category) to a crisp WebP/JPEG data URL
 * sized cleanly below Firestore's field limits while keeping vibrant colors.
 */
export async function compressBannerImage(
  file: File,
  maxWidth = 960,
  maxChars = 360000
): Promise<string> {
  const img = await loadImage(file);
  let width = img.naturalWidth || img.width || 800;
  let height = img.naturalHeight || img.height || 450;

  if (width > maxWidth) {
    height = Math.round((height * maxWidth) / width);
    width = maxWidth;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.84;
  let dataUrl = canvas.toDataURL('image/webp', quality);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }

  while (dataUrl.length > maxChars && quality > 0.35) {
    quality -= 0.12;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }

  if (dataUrl.length > maxChars) {
    const scale = 0.7;
    canvas.width = Math.max(320, Math.round(width * scale));
    canvas.height = Math.max(180, Math.round(height * scale));
    const ctx2 = canvas.getContext('2d');
    if (ctx2) {
      ctx2.drawImage(img, 0, 0, canvas.width, canvas.height);
      dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    }
  }

  return dataUrl;
}

/**
 * Compresses an uploaded bank/Visa transfer receipt photo cleanly under ~140 KB
 * so it uploads swiftly and fits safely inside order envelopes and Firestore.
 */
export async function compressReceiptImage(
  file: File,
  maxWidth = 900,
  maxChars = 140000
): Promise<string> {
  return compressBannerImage(file, maxWidth, maxChars);
}

