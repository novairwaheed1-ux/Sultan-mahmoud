import { MENU_ITEMS } from '../../src/data/menuData.ts';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_HERO_SLIDES,
  DEFAULT_OFFERS,
  DEFAULT_SITE_SETTINGS,
  HERO_BANNERS_EPOCH,
} from '../../src/data/storeDefaults.ts';
import { resolveDishImage } from '../../src/utils/dishImageMapper.ts';
import type { Category, HeroSlideConfig, MenuItem, Offer, SiteSettings } from '../../src/types.ts';
import type { BackendEnv, CatalogSnapshotState } from './types.ts';
import { fetchPublicCollectionRest, fetchPublicDocRest } from './firebaseRest.ts';

const STATIC_IMAGE_BY_ID = new Map(MENU_ITEMS.map((m) => [m.id, m.image]));

export function normalizeMenuItemsImages(items: MenuItem[]): MenuItem[] {
  return items.map((item) => {
    const img = (item.image || '').trim();
    const isDrink = item.category === 'drinks';
    const hasStudioOrDataImg =
      img.startsWith('/assets/aistudio/') ||
      img.startsWith('data:') ||
      img.startsWith('http');
    const isValidDrinkImg =
      isDrink && (img === '/dishes/drink_cola.webp' || img === '/dishes/drink_water.webp');
    if (hasStudioOrDataImg || isValidDrinkImg) {
      return item;
    }
    const upgraded =
      STATIC_IMAGE_BY_ID.get(item.id) ||
      resolveDishImage(item.name || '', item.category || '', img);
    return { ...item, image: upgraded };
  });
}

const CATEGORY_DISCOUNT_EPOCH = '2026-12-19T18:00:00.000Z';

export function normalizeCategoriesList(rawCats: Category[]): Category[] {
  const defaultCatMap = new Map(DEFAULT_CATEGORIES.map((c) => [c.id, c]));
  return rawCats
    .filter((c) => c.id !== 'all')
    .map((c) => {
      const def = defaultCatMap.get(c.id);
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

export function normalizeSiteSettings(raw: Partial<SiteSettings> | null): SiteSettings {
  if (!raw) return { ...DEFAULT_SITE_SETTINGS };
  const rawUpdatedAt =
    typeof (raw as any).updatedAt === 'string'
      ? (raw as any).updatedAt
      : typeof (raw as any)._updateTime === 'string'
      ? (raw as any)._updateTime
      : '';
  const isBeforeHeroEpoch = !rawUpdatedAt || rawUpdatedAt < HERO_BANNERS_EPOCH;
  const rawSlides = Array.isArray(raw.heroSlides) ? raw.heroSlides : null;
  const heroSlides: HeroSlideConfig[] =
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
    ...DEFAULT_SITE_SETTINGS,
    ...raw,
    heroSlides,
    secondaryPhone:
      raw.secondaryPhone && raw.secondaryPhone.includes('01284423494')
        ? ''
        : raw.secondaryPhone || '',
    whatsappPhone:
      !raw.whatsappPhone || raw.whatsappPhone.includes('01284423494')
        ? DEFAULT_SITE_SETTINGS.whatsappPhone
        : raw.whatsappPhone,
  };
}

let cachedSnapshot: CatalogSnapshotState = {
  version: 1,
  menuItems: normalizeMenuItemsImages([...MENU_ITEMS]),
  categories: [...DEFAULT_CATEGORIES],
  offers: [...DEFAULT_OFFERS],
  settings: { ...DEFAULT_SITE_SETTINGS },
};
let lastFetchMs = 0;

export async function getLiveCatalog(
  env: BackendEnv,
  forceRefresh = false
): Promise<CatalogSnapshotState> {
  const now = Date.now();

  if (!forceRefresh && now - lastFetchMs < 60_000) {
    return cachedSnapshot;
  }

  // Try optional KV snapshot first if recently updated via admin sync
  if (!forceRefresh && env.SULTAN_KV) {
    try {
      const kvSnap = (await env.SULTAN_KV.get('catalog:snapshot', 'json')) as CatalogSnapshotState | null;
      if (kvSnap && Array.isArray(kvSnap.menuItems) && kvSnap.menuItems.length > 0) {
        cachedSnapshot = {
          version: Number(kvSnap.version) || cachedSnapshot.version,
          menuItems: normalizeMenuItemsImages(kvSnap.menuItems),
          categories: normalizeCategoriesList(kvSnap.categories || DEFAULT_CATEGORIES),
          offers: Array.isArray(kvSnap.offers) ? kvSnap.offers : DEFAULT_OFFERS,
          settings: normalizeSiteSettings(kvSnap.settings),
        };
        lastFetchMs = now;
        return cachedSnapshot;
      }
    } catch {}
  }

  const [fsMenu, fsCats, fsOffers, fsSettings] = await Promise.all([
    fetchPublicCollectionRest<MenuItem & { _updateTime?: string }>(env, 'menu_items'),
    fetchPublicCollectionRest<Category & { _updateTime?: string }>(env, 'categories'),
    fetchPublicCollectionRest<Offer & { _updateTime?: string }>(env, 'offers'),
    fetchPublicDocRest<SiteSettings & { _updateTime?: string }>(env, 'settings', 'site'),
  ]);

  let nextMenu = cachedSnapshot.menuItems;
  if (fsMenu && fsMenu.length > 0 && !fsMenu.some((m) => m.id?.startsWith('pz-'))) {
    nextMenu = normalizeMenuItemsImages(
      fsMenu.map(({ _updateTime, ...rest }) => rest as MenuItem)
    );
  }

  let nextCats = cachedSnapshot.categories;
  if (fsCats && fsCats.length > 0) {
    nextCats = normalizeCategoriesList(
      fsCats.map(({ _updateTime, ...rest }) => rest as Category)
    );
  }

  let nextOffers = cachedSnapshot.offers;
  if (fsOffers) {
    nextOffers = fsOffers.map(({ _updateTime, ...rest }) => rest as Offer);
  }

  let nextSettings = cachedSnapshot.settings;
  if (fsSettings) {
    const { _updateTime, ...cleanSettings } = fsSettings;
    nextSettings = normalizeSiteSettings(cleanSettings);
  }

  // Deterministic content version from live timestamps across stateless isolates
  const latestTimestampMs = [
    ...(fsMenu || []).map((x) => Date.parse(x._updateTime || '') || 0),
    ...(fsCats || []).map((x) => Date.parse(x._updateTime || '') || 0),
    ...(fsOffers || []).map((x) => Date.parse(x._updateTime || '') || 0),
    Date.parse(fsSettings?._updateTime || '') || 0,
  ].reduce((max, t) => (t > max ? t : max), 0);

  cachedSnapshot = {
    version: Math.max(cachedSnapshot.version, latestTimestampMs > 0 ? latestTimestampMs : 1),
    menuItems: nextMenu,
    categories: nextCats,
    offers: nextOffers,
    settings: nextSettings,
  };
  lastFetchMs = now;
  return cachedSnapshot;
}

export async function updateCatalogOverride(
  env: BackendEnv,
  patch: {
    menuItems?: MenuItem[];
    categories?: Category[];
    offers?: Offer[];
    settings?: Partial<SiteSettings>;
  }
): Promise<CatalogSnapshotState> {
  const current = await getLiveCatalog(env, false);
  const nextVersion = Math.max(current.version + 1, Date.now());

  const nextState: CatalogSnapshotState = {
    version: nextVersion,
    menuItems:
      Array.isArray(patch.menuItems) && patch.menuItems.length > 0
        ? normalizeMenuItemsImages(patch.menuItems)
        : current.menuItems,
    categories:
      Array.isArray(patch.categories) && patch.categories.length > 0
        ? normalizeCategoriesList(patch.categories)
        : current.categories,
    offers: Array.isArray(patch.offers) ? patch.offers : current.offers,
    settings:
      patch.settings && typeof patch.settings === 'object'
        ? normalizeSiteSettings({
            ...current.settings,
            ...patch.settings,
            updatedAt: new Date().toISOString(),
          } as Partial<SiteSettings>)
        : current.settings,
  };

  cachedSnapshot = nextState;
  lastFetchMs = Date.now();

  if (env.SULTAN_KV) {
    try {
      await env.SULTAN_KV.put('catalog:snapshot', JSON.stringify(nextState), {
        expirationTtl: 60 * 60 * 24,
      });
    } catch {}
  }

  return nextState;
}
