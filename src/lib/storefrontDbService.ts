import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { OperationType, handleFirestoreError } from './dbService';
import type { Category, HeroSlideConfig, Offer, SiteSettings } from '../types';
import {
  ADMIN_EMAIL,
  DEFAULT_CATEGORIES,
  DEFAULT_HERO_SLIDES,
  DEFAULT_OFFERS,
  DEFAULT_SITE_SETTINGS,
  HERO_BANNERS_EPOCH,
} from '../data/storeDefaults';

function isFirestoreAdminSignedIn(): boolean {
  const u = auth.currentUser;
  return Boolean(u && u.emailVerified && u.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase());
}

const CATEGORY_DISCOUNT_EPOCH = '2026-12-19T18:00:00.000Z';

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

// ================================
// Categories Service
// ================================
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

export async function ensureCategoriesAndSettingsSeeded(): Promise<void> {
  if (!isFirestoreAdminSignedIn()) return;
  try {
    const catSnap = await getDocs(query(collection(db, 'categories'), limit(5)));
    if (catSnap.empty) {
      await Promise.all(
        DEFAULT_CATEGORIES.map((c) =>
          setDoc(
            doc(db, 'categories', c.id),
            { ...c, updatedAt: new Date().toISOString() },
            { merge: true }
          )
        )
      );
    }
    const settingsSnap = await getDoc(doc(db, 'settings', 'site'));
    if (!settingsSnap.exists()) {
      await setDoc(
        doc(db, 'settings', 'site'),
        { ...DEFAULT_SITE_SETTINGS, updatedAt: new Date().toISOString() },
        { merge: true }
      );
    }
  } catch {}
}

export function subscribeToCategories(
  onUpdate: (categories: Category[]) => void
): () => void {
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

export async function saveCategoryToFirestore(category: Category): Promise<void> {
  if (!isFirestoreAdminSignedIn()) return;
  const path = `categories/${category.id}`;
  try {
    await ensureCategoriesAndSettingsSeeded();
    await setDoc(
      doc(db, 'categories', category.id),
      {
        id: category.id,
        name: category.name.trim(),
        subtitle: (category.subtitle || '').trim(),
        image: category.image || '/assets/aistudio/Unknown-13_180cecda.webp',
        icon: category.icon || '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp',
        sortOrder: Number(category.sortOrder ?? 1),
        visible: category.visible !== false,
        discountPercent: Number(category.discountPercent ?? 0),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCategoryFromFirestore(categoryId: string): Promise<void> {
  if (!isFirestoreAdminSignedIn()) return;
  const path = `categories/${categoryId}`;
  try {
    await ensureCategoriesAndSettingsSeeded();
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ================================
// Offers Service
// ================================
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

export async function saveOfferToFirestore(offer: Offer): Promise<void> {
  if (!isFirestoreAdminSignedIn()) return;
  const path = `offers/${offer.id}`;
  try {
    await setDoc(
      doc(db, 'offers', offer.id),
      {
        id: offer.id,
        title: offer.title.trim(),
        description: (offer.description || '').trim(),
        discountPercent: Math.max(2, Math.min(90, Number(offer.discountPercent) || 10)),
        startDate: offer.startDate || '',
        endDate: offer.endDate || '',
        active: Boolean(offer.active),
        targetType: offer.targetType || 'all',
        categoryId: offer.categoryId || null,
        itemIds: Array.isArray(offer.itemIds) ? offer.itemIds : [],
        bannerImage: offer.bannerImage || null,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteOfferFromFirestore(offerId: string): Promise<void> {
  if (!isFirestoreAdminSignedIn()) return;
  const path = `offers/${offerId}`;
  try {
    await deleteDoc(doc(db, 'offers', offerId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ================================
// Site Content & Settings Service
// ================================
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

export function subscribeToSiteSettings(
  onUpdate: (settings: SiteSettings) => void
): () => void {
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

export async function saveSiteSettingsToFirestore(
  settings: SiteSettings
): Promise<void> {
  if (!isFirestoreAdminSignedIn()) return;
  const path = 'settings/site';
  const normalizedSlides = (
    Array.isArray(settings.heroSlides) && settings.heroSlides.length > 0
      ? settings.heroSlides
      : DEFAULT_HERO_SLIDES
  )
    .slice(0, 5)
    .map((sl, idx) => ({
      id: (sl.id || `hero-slide-${idx + 1}`).trim(),
      image: (sl.image || DEFAULT_HERO_SLIDES[0].image).trim(),
      badge: (sl.badge || '').trim().slice(0, 80),
      headline: (sl.headline ?? '').trim().slice(0, 180),
      subline: (sl.subline ?? '').trim().slice(0, 320),
      targetCategoryId: sl.targetCategoryId ? String(sl.targetCategoryId).trim() : null,
    }));
  try {
    await setDoc(
      doc(db, 'settings', 'site'),
      {
        heroTitle: (settings.heroTitle || DEFAULT_SITE_SETTINGS.heroTitle).trim(),
        heroSubtitle: (settings.heroSubtitle || '').trim(),
        heroImage: (normalizedSlides[0]?.image || settings.heroImage || DEFAULT_SITE_SETTINGS.heroImage).trim(),
        heroOfferEnabled: Boolean(settings.heroOfferEnabled),
        heroOfferBadgeText: (settings.heroOfferBadgeText || DEFAULT_SITE_SETTINGS.heroOfferBadgeText).trim(),
        heroSlides: normalizedSlides,
        pickupTitle: (settings.pickupTitle || DEFAULT_SITE_SETTINGS.pickupTitle).trim(),
        pickupDescription: (settings.pickupDescription || '').trim(),
        pickupTimeEstimate: (settings.pickupTimeEstimate || '').trim(),
        contactPhone: (settings.contactPhone || DEFAULT_SITE_SETTINGS.contactPhone).trim(),
        secondaryPhone: (settings.secondaryPhone || '').trim(),
        whatsappPhone: (settings.whatsappPhone || DEFAULT_SITE_SETTINGS.whatsappPhone).trim(),
        address: (settings.address || DEFAULT_SITE_SETTINGS.address).trim(),
        workingHours: (settings.workingHours || '').trim(),
        footerAbout: (settings.footerAbout || '').trim(),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ================================
// Per-User Favorites Service (/users/{uid}/favorites/{itemId})
// ================================
export function subscribeToUserFavorites(
  uid: string | undefined,
  onUpdate: (favoriteIds: string[]) => void
): () => void {
  if (!uid) {
    onUpdate([]);
    return () => {};
  }
  try {
    return onSnapshot(
      collection(db, 'users', uid, 'favorites'),
      (snap) => {
        const ids: string[] = [];
        snap.forEach((d) => ids.push(d.id));
        onUpdate(ids);
      },
      (err) => {
        console.warn('Favorites listener notice:', err);
      }
    );
  } catch {
    return () => {};
  }
}

export async function toggleUserFavoriteInFirestore(
  uid: string,
  itemId: string,
  shouldFavorite: boolean
): Promise<void> {
  const path = `users/${uid}/favorites/${itemId}`;
  try {
    const favRef = doc(db, 'users', uid, 'favorites', itemId);
    if (shouldFavorite) {
      await setDoc(favRef, {
        itemId,
        addedAt: new Date().toISOString(),
      });
    } else {
      await deleteDoc(favRef);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
