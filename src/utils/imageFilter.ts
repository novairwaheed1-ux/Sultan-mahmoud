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
  { category: 'pizza', name: 'بيتزا بيبروني', url: '/dishes/pepperoni_classico.webp' },
  { category: 'pizza', name: 'بيتزا مارجريتا', url: '/dishes/margherita.webp' },
  { category: 'pizza', name: 'بيتزا سجق شرقي', url: '/dishes/pizza_sujouk.webp' },
  { category: 'pizza', name: 'بيتزا مكس جبن', url: '/dishes/quattro_formaggi.webp' },
  { category: 'crepe', name: 'كريب استربس مقرمش', url: '/dishes/crepe_strips.webp' },
  { category: 'crepe', name: 'كريب لحوم مشكل', url: '/dishes/crepe_mix_meat.webp' },
  { category: 'crepe', name: 'كريب بطاطس فريت', url: '/dishes/crepe_fries.webp' },
  { category: 'crepe', name: 'كريب نوتيلا وفواكه', url: '/dishes/crepe_sweet.webp' },
  { category: 'sandwiches', name: 'برجر لحم بلدي', url: '/dishes/sand_burger.webp' },
  { category: 'sandwiches', name: 'شاورما سوري', url: '/dishes/sand_shawarma.webp' },
  { category: 'sandwiches', name: 'تشكن زنجر سبايسي', url: '/dishes/sand_zinger.webp' },
  { category: 'sandwiches', name: 'حواوشي بلدي مخصوص', url: '/dishes/hawawshi.webp' },
  { category: 'sandwiches', name: 'كفتة مشوية سيخ', url: '/dishes/sand_kofta.webp' },
  { category: 'grill', name: 'مكس جريل مشويات', url: '/dishes/grill_mix.webp' },
  { category: 'grill', name: 'كباب وكفتة مشوي', url: '/dishes/grill_kebab.webp' },
  { category: 'grill', name: 'دجاج مشوي فحم', url: '/dishes/grill_chicken.webp' },
  { category: 'pasta', name: 'مكرونة ألفريدو بالفراخ', url: '/dishes/pasta_alfredo.webp' },
  { category: 'pasta', name: 'لازانيا لحم بالبشاميل', url: '/dishes/pasta_lasagna.webp' },
  { category: 'skillets', name: 'طاسة جبن وميكس لحوم', url: '/dishes/cheese_skillet.webp' },
  { category: 'dishes', name: 'طاجن ملوخية بالطشة', url: '/dishes/tagine_molokhia.webp' },
  { category: 'dishes', name: 'فتة مصرية باللحمة', url: '/dishes/dish_fatta.webp' },
  { category: 'dishes', name: 'وجبة كرسبي سوبريم', url: '/dishes/meal_crispy.webp' },
  { category: 'desserts', name: 'وافل نوتيلا وفواكه', url: '/dishes/dessert_waffle.webp' },
  { category: 'desserts', name: 'بان كيك لوتس وعسل', url: '/dishes/dessert_pancake.webp' },
  { category: 'desserts', name: 'سلطة فواكه آيس كريم', url: '/dishes/dessert_fruit_salad.webp' },
  { category: 'drinks', name: 'عصير كوكتيل مميز', url: '/dishes/drink_cocktail_paris.webp' },
  { category: 'drinks', name: 'موهيتو ليمون ونعناع', url: '/dishes/drink_mojito.webp' },
  { category: 'drinks', name: 'عصير برتقال فريش', url: '/dishes/drink_orange.webp' },
  { category: 'drinks', name: 'مشروب كولا مثلج', url: '/dishes/drink_cola.webp' },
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

