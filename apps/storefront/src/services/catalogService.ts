import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  limit,
} from 'firebase/firestore';
import {
  db,
  MENU_ITEMS as STATIC_MENU_ITEMS,
  DEFAULT_CATEGORIES,
  DEFAULT_HERO_SLIDES,
  DEFAULT_OFFERS,
  DEFAULT_SITE_SETTINGS,
  HERO_BANNERS_EPOCH,
  resolveDishImage,
  type Category,
  type HeroSlideConfig,
  type MenuItem,
  type Offer,
  type SiteSettings,
} from '@sultan/shared';

const CACHE_TTL_MS = 10 * 60 * 1000;
const CATEGORY_DISCOUNT_EPOCH = '2026-12-19T18:00:00.000Z';

const SULTAN_CATEGORY_IDS = new Set([
  'grilled-chicken',
  'broasted',
  'shawarma-meals',
  'shawarma-sandwiches',
  'fatta',
  'shawarma-weight',
  'western-sandwiches',
  'western-meals',
  'grill',
  'crepe',
  'fateela',
  'appetizers',
  'drinks',
]);

const STATIC_IMAGE_BY_ID = new Map(STATIC_MENU_ITEMS.map((item) => [item.id, item.image]));

function enforceStaticImages(items: MenuItem[]): MenuItem[] {
  return items.map((item) => {
    const rawImg = typeof item.image === 'string' ? item.image.trim() : '';
    const isCustomOrStudioImage =
      rawImg.startsWith('/assets/aistudio/') ||
      rawImg.startsWith('data:') ||
      rawImg.startsWith('http');
    const isDrinkCutout = item.category === 'drinks' && rawImg.startsWith('/dishes/');

    const resolvedImage =
      isCustomOrStudioImage || isDrinkCutout
        ? rawImg
        : STATIC_IMAGE_BY_ID.get(item.id) || resolveDishImage(item.name, item.category, rawImg);

    return {
      ...item,
      available: item.available !== false,
      discountPercent: Number(item.discountPercent || 0) <= 1 ? 0 : Number(item.discountPercent),
      image: resolvedImage,
    };
  });
}

function isLegacyMenu(items: MenuItem[]): boolean {
  if (!items || items.length === 0) return true;
  const hasSultanItems = items.some(
    (i) => SULTAN_CATEGORY_IDS.has(i.category) && !i.id.startsWith('pz-')
  );
  const hasLegacyPizza = items.some(
    (i) => i.id.startsWith('pz-') || i.category === 'pizza' || i.category === 'skillets'
  );
  return !hasSultanItems || hasLegacyPizza;
}

let inMemoryCache: MenuItem[] | null = null;
let lastFetchTimestamp = 0;
const updateListeners = new Set<(items: MenuItem[]) => void>();

function getCachedItems(): MenuItem[] | null {
  if (inMemoryCache && inMemoryCache.length > 0 && !isLegacyMenu(inMemoryCache)) {
    return enforceStaticImages(inMemoryCache);
  }
  return null;
}

function saveToCache(items: MenuItem[]) {
  if (!items || items.length === 0) return;
  inMemoryCache = enforceStaticImages(items);
  lastFetchTimestamp = Date.now();
}

function notifyListeners(items: MenuItem[]) {
  updateListeners.forEach((listener) => {
    try {
      listener(items);
    } catch {}
  });
}

async function getDocsWithTimeout(colRef: any, timeoutMs = 4000) {
  return Promise.race([
    getDocs(colRef),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Firestore connection timeout')), timeoutMs)
    ),
  ]);
}

async function refreshFromFirestoreBackground(): Promise<void> {
  try {
    const querySnapshot = await getDocsWithTimeout(collection(db, 'menu_items'), 4000);
    if (!querySnapshot.empty) {
      const items: MenuItem[] = [];
      querySnapshot.forEach((d) => {
        items.push(d.data() as MenuItem);
      });
      if (!isLegacyMenu(items)) {
        const sanitized = enforceStaticImages(items);
        saveToCache(sanitized);
      }
    }
  } catch {}
}

export async function fetchMenuItems(): Promise<MenuItem[]> {
  const cached = getCachedItems();
  const isFresh = cached && Date.now() - lastFetchTimestamp < CACHE_TTL_MS;

  if (cached && isFresh) return cached;
  if (cached && cached.length > 0) {
    refreshFromFirestoreBackground().catch(() => {});
    return cached;
  }

  try {
    const querySnapshot = await getDocsWithTimeout(collection(db, 'menu_items'), 3500);
    if (!querySnapshot.empty) {
      const items: MenuItem[] = [];
      querySnapshot.forEach((d) => {
        items.push(d.data() as MenuItem);
      });
      if (isLegacyMenu(items)) {
        saveToCache(STATIC_MENU_ITEMS);
        return STATIC_MENU_ITEMS;
      }
      const sanitized = enforceStaticImages(items);
      saveToCache(sanitized);
      return sanitized;
    }
    saveToCache(STATIC_MENU_ITEMS);
    return STATIC_MENU_ITEMS;
  } catch {
    saveToCache(STATIC_MENU_ITEMS);
    return STATIC_MENU_ITEMS;
  }
}

export async function syncMenuWithFirestore(): Promise<MenuItem[]> {
  try {
    const querySnapshot = await getDocsWithTimeout(collection(db, 'menu_items'), 4000);
    if (!querySnapshot.empty) {
      const items: MenuItem[] = [];
      querySnapshot.forEach((d) => {
        items.push(d.data() as MenuItem);
      });
      if (isLegacyMenu(items)) {
        saveToCache(STATIC_MENU_ITEMS);
        return STATIC_MENU_ITEMS;
      }
      const sanitized = enforceStaticImages(items);
      saveToCache(sanitized);
      return sanitized;
    }
    saveToCache(STATIC_MENU_ITEMS);
    return STATIC_MENU_ITEMS;
  } catch {
    const cached = getCachedItems();
    return cached && cached.length > 0 ? cached : STATIC_MENU_ITEMS;
  }
}

export function subscribeToMenuUpdates(onUpdate: (items: MenuItem[]) => void): () => void {
  updateListeners.add(onUpdate);
  let firestoreUnsubscribe = () => {};
  try {
    firestoreUnsubscribe = onSnapshot(
      query(collection(db, 'menu_items'), limit(250)),
      (snapshot) => {
        if (!snapshot.empty) {
          const items: MenuItem[] = [];
          snapshot.forEach((d) => {
            items.push(d.data() as MenuItem);
          });
          if (!isLegacyMenu(items)) {
            const sanitized = enforceStaticImages(items);
            saveToCache(sanitized);
            notifyListeners(sanitized);
          }
        }
      },
      (err) => {
        console.warn('Menu Firestore listener notice:', err);
      }
    );
  } catch {}

  return () => {
    updateListeners.delete(onUpdate);
    firestoreUnsubscribe();
  };
}

function normalizeCategoriesFromFirestore(list: Category[]): Category[] {
  const defaultMap = new Map(DEFAULT_CATEGORIES.map((c) => [c.id, c]));
  return list
    .filter((c) => c.id !== 'all')
    .map((c) => {
      const def = defaultMap.get(c.id);
      const updatedAtStr = typeof (c as any).updatedAt === 'string' ? (c as any).updatedAt : '';
      const isBeforeEpoch = !updatedAtStr || updatedAtStr < CATEGORY_DISCOUNT_EPOCH;
      const rawDiscount = Number(c.discountPercent ?? 0);
      const resolvedDiscount = isBeforeEpoch
        ? def?.discountPercent ?? 0
        : rawDiscount === 1
        ? 0
        : Math.max(0, Math.min(90, rawDiscount));

      const base: Category = {
        ...c,
        discountPercent: resolvedDiscount,
      };

      if (
        c.id === 'drinks' &&
        (!c.image || c.image.includes('drinks_category') || c.image.includes('/images/categories/'))
      ) {
        return {
          ...base,
          image: def?.image || '/dishes/drink_cola.webp',
          icon: def?.icon || '/dishes/drink_cola.webp',
        };
      }
      if (c.image && c.image.startsWith('/images/categories/') && def?.image) {
        return { ...base, image: def.image, icon: def.icon };
      }
      return base;
    });
}

export async function fetchCategoriesFromFirestore(): Promise<Category[]> {
  try {
    const q = query(collection(db, 'categories'), orderBy('sortOrder', 'asc'));
    const snap = await getDocs(q);
    if (snap.empty) return DEFAULT_CATEGORIES;
    const list: Category[] = [];
    snap.forEach((d) => list.push({ id: d.id, ...(d.data() as any) }));
    const normalized = normalizeCategoriesFromFirestore(list);
    return normalized.length > 0 ? normalized : DEFAULT_CATEGORIES;
  } catch {
    return DEFAULT_CATEGORIES;
  }
}

export function subscribeToCategories(onUpdate: (categories: Category[]) => void): () => void {
  try {
    const q = query(collection(db, 'categories'), orderBy('sortOrder', 'asc'), limit(50));
    return onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          onUpdate(DEFAULT_CATEGORIES);
          return;
        }
        const list: Category[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...(d.data() as any) }));
        const normalized = normalizeCategoriesFromFirestore(list);
        onUpdate(normalized.length > 0 ? normalized : DEFAULT_CATEGORIES);
      },
      () => {
        onUpdate(DEFAULT_CATEGORIES);
      }
    );
  } catch {
    return () => {};
  }
}

export async function fetchOffersFromFirestore(): Promise<Offer[]> {
  try {
    const snap = await getDocs(collection(db, 'offers'));
    if (snap.empty) return DEFAULT_OFFERS;
    const list: Offer[] = [];
    snap.forEach((d) => list.push({ id: d.id, ...(d.data() as any) }));
    return list;
  } catch {
    return DEFAULT_OFFERS;
  }
}

export function subscribeToOffers(onUpdate: (offers: Offer[]) => void): () => void {
  try {
    return onSnapshot(
      query(collection(db, 'offers'), limit(50)),
      (snap) => {
        const list: Offer[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...(d.data() as any) }));
        onUpdate(list);
      },
      () => {
        onUpdate(DEFAULT_OFFERS);
      }
    );
  } catch {
    return () => {};
  }
}

function normalizeLegacySiteSettings(raw: Partial<SiteSettings>): SiteSettings {
  const merged: SiteSettings = { ...DEFAULT_SITE_SETTINGS, ...raw };
  const cleanSecondary =
    merged.secondaryPhone && merged.secondaryPhone.replace(/\D/g, '').includes('01284423494')
      ? ''
      : merged.secondaryPhone || '';
  const cleanWhatsapp =
    !merged.whatsappPhone || merged.whatsappPhone.replace(/\D/g, '').includes('01284423494')
      ? DEFAULT_SITE_SETTINGS.whatsappPhone
      : merged.whatsappPhone;
  const cleanContact =
    !merged.contactPhone || merged.contactPhone.replace(/\D/g, '').includes('01284423494')
      ? DEFAULT_SITE_SETTINGS.contactPhone
      : merged.contactPhone;

  const rawUpdatedAt = typeof (raw as any).updatedAt === 'string' ? (raw as any).updatedAt : '';
  const isBeforeHeroEpoch = !rawUpdatedAt || rawUpdatedAt < HERO_BANNERS_EPOCH;
  const rawSlides = Array.isArray(raw.heroSlides) ? raw.heroSlides : null;
  const cleanSlides: HeroSlideConfig[] =
    !isBeforeHeroEpoch && rawSlides && rawSlides.length > 0
      ? rawSlides.slice(0, 5).map((sl, idx) => ({
          id: typeof sl?.id === 'string' && sl.id.trim() ? sl.id.trim() : `hero-slide-${idx + 1}`,
          image:
            typeof sl?.image === 'string' && sl.image.trim()
              ? sl.image.trim()
              : DEFAULT_HERO_SLIDES[idx % DEFAULT_HERO_SLIDES.length].image,
          badge: typeof sl?.badge === 'string' ? sl.badge.trim() : '',
          headline: typeof sl?.headline === 'string' ? sl.headline.trim() : '',
          subline: typeof sl?.subline === 'string' ? sl.subline.trim() : '',
          targetCategoryId:
            typeof sl?.targetCategoryId === 'string' && sl.targetCategoryId.trim()
              ? sl.targetCategoryId.trim()
              : null,
        }))
      : DEFAULT_HERO_SLIDES;

  return {
    ...merged,
    contactPhone: cleanContact,
    secondaryPhone: cleanSecondary,
    whatsappPhone: cleanWhatsapp,
    heroOfferEnabled: Boolean(merged.heroOfferEnabled),
    heroOfferBadgeText:
      merged.heroOfferBadgeText && merged.heroOfferBadgeText.trim().length > 0
        ? merged.heroOfferBadgeText
        : DEFAULT_SITE_SETTINGS.heroOfferBadgeText,
    heroSlides: cleanSlides,
    heroTitle:
      !merged.heroTitle ||
      merged.heroTitle.includes('البحرية') ||
      merged.heroTitle.includes('السمكي') ||
      merged.heroTitle === 'أصل المذاق السوري الأصيل'
        ? DEFAULT_SITE_SETTINGS.heroTitle
        : merged.heroTitle,
    heroSubtitle:
      !merged.heroSubtitle ||
      merged.heroSubtitle.includes('البحرية') ||
      merged.heroSubtitle.includes('السمكي')
        ? DEFAULT_SITE_SETTINGS.heroSubtitle
        : merged.heroSubtitle,
    footerAbout:
      !merged.footerAbout ||
      merged.footerAbout.includes('والسمكي') ||
      merged.footerAbout.includes('البحرية')
        ? DEFAULT_SITE_SETTINGS.footerAbout
        : merged.footerAbout,
    workingHours:
      !merged.workingHours ||
      merged.workingHours === 'يومياً من 11:00 صباحاً حتى 2:00 بعد منتصف الليل'
        ? DEFAULT_SITE_SETTINGS.workingHours
        : merged.workingHours,
  };
}

export async function fetchSiteSettings(): Promise<SiteSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'site'));
    if (!snap.exists()) return DEFAULT_SITE_SETTINGS;
    return normalizeLegacySiteSettings(snap.data() as Partial<SiteSettings>);
  } catch {
    return DEFAULT_SITE_SETTINGS;
  }
}

export function subscribeToSiteSettings(onUpdate: (settings: SiteSettings) => void): () => void {
  try {
    return onSnapshot(
      doc(db, 'settings', 'site'),
      (snap) => {
        if (!snap.exists()) {
          onUpdate(DEFAULT_SITE_SETTINGS);
          return;
        }
        onUpdate(normalizeLegacySiteSettings(snap.data() as Partial<SiteSettings>));
      },
      () => {
        onUpdate(DEFAULT_SITE_SETTINGS);
      }
    );
  } catch {
    return () => {};
  }
}
