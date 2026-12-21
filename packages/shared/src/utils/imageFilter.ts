/**
 * Client-Side Image Background Removal, Compression, and Curated Food Presets
 */

export interface BackgroundRemovalOptions {
  tolerance?: number;
  featherRadius?: number;
  mode?: 'smart_auto' | 'aggressive_white' | 'delicate';
}

export function getImageFilterStyle(_category?: string): string {
  return 'none';
}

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

function colorDistance(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

export async function removeImageBackground(
  imageSource: string | File | HTMLImageElement,
  options: BackgroundRemovalOptions = {}
): Promise<string> {
  const { tolerance = 42 } = options;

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

  const samplePoints: [number, number][] = [
    [0, 0],
    [w - 1, 0],
    [0, h - 1],
    [w - 1, h - 1],
    [Math.floor(w / 4), 0],
    [Math.floor((3 * w) / 4), 0],
    [Math.floor(w / 4), h - 1],
    [Math.floor((3 * w) / 4), h - 1],
    [0, Math.floor(h / 4)],
    [0, Math.floor((3 * h) / 4)],
    [w - 1, Math.floor(h / 4)],
    [w - 1, Math.floor((3 * h) / 4)],
  ];

  let sumR = 0,
    sumG = 0,
    sumB = 0,
    count = 0;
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
    const isPureWhiteOrLight = r > 230 && g > 230 && b > 230;
    const isLightNeutralShadow =
      Math.abs(r - g) < 22 &&
      Math.abs(g - b) < 22 &&
      (r > 155 || (cy > h * 0.72 && r > 105));

    if (dist < baseThreshold || isPureWhiteOrLight || isLightNeutralShadow) {
      data[pidx + 3] = 0;
      if (cx > 0 && !visited[cidx - 1]) queue.push(cx - 1, cy);
      if (cx < w - 1 && !visited[cidx + 1]) queue.push(cx + 1, cy);
      if (cy > 0 && !visited[cidx - w]) queue.push(cx, cy - 1);
      if (cy < h - 1 && !visited[cidx + w]) queue.push(cx, cy + 1);
    } else if (dist < softThreshold) {
      const alphaRatio = (dist - baseThreshold) / (softThreshold - baseThreshold);
      data[pidx + 3] = Math.round(data[pidx + 3] * Math.pow(alphaRatio, 1.2));
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < 3 || x >= w - 3 || y < 3 || y >= h - 3) {
        const idx = (y * w + x) * 4;
        const r = data[idx],
          g = data[idx + 1],
          b = data[idx + 2];
        if (
          (r > 175 && g > 175 && b > 175) ||
          (Math.abs(r - g) < 20 && Math.abs(g - b) < 20 && r > 115)
        ) {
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
  { category: 'shawarma-meals', name: 'شاورما عربي سنجل (4 قطع)', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-2_12c6af07.webp' },
  { category: 'shawarma-meals', name: 'شاورما عربي دوبل', url: '/assets/aistudio/image_6e7ae45e0004_5dbafc3d.webp' },
  { category: 'shawarma-meals', name: 'صينية وجبات شاورما عائلي', url: '/assets/aistudio/image_eb334857d017_d6af3d5e.webp' },
  { category: 'grilled-chicken', name: 'فرخة شواية كاملة', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp' },
  { category: 'grilled-chicken', name: 'فرخة مشوية على الفحم كاملة', url: '/assets/aistudio/image_6cd84fa99c3f_b9ef7f34.webp' },
  { category: 'broasted', name: 'بروستد 2 قطعة', url: '/assets/aistudio/image_0c34e7411984_6f1359f7.webp' },
  { category: 'broasted', name: 'بروستد 4 قطع (صحن أبيض)', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-5_086a51ee.webp' },
  { category: 'fatta', name: 'فتة شاورما فراخ', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-4_7d3dc31c.webp' },
  { category: 'western', name: 'ساندوتش زنجر فرنساوي', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-7_b082290f.webp' },
  { category: 'western-meals', name: 'وجبة كريسبي استربس', url: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-6_726dbe61.webp' },
  { category: 'grill', name: 'صينية مشويات مشكلة فحم', url: '/assets/aistudio/image_e53b0404640d_dd517d3b.webp' },
  { category: 'crepe', name: 'كريب شاورما فراخ', url: '/assets/aistudio/Unknown-14_70521bd2.webp' },
  { category: 'fateela', name: 'فتيلة / قنابل السلطان 6 قطع', url: '/assets/aistudio/Unknown-24_58cf0b45.webp' },
  { category: 'appetizers', name: 'تومية سوري ومخلل وبطاطس', url: '/assets/aistudio/image_8f1c97db7d36_e6e678c8.webp' },
  { category: 'drinks', name: 'كوكاكولا مثلجة', url: '/dishes/drink_cola.webp' },
  { category: 'drinks', name: 'مياه معدنية', url: '/dishes/drink_water.webp' },
];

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

export async function compressReceiptImage(
  file: File,
  maxWidth = 900,
  maxChars = 140000
): Promise<string> {
  return compressBannerImage(file, maxWidth, maxChars);
}
