import {
  collection,
  getDocs,
  writeBatch,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc,
  query,
  limit,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { MENU_ITEMS as STATIC_MENU_ITEMS } from '../data/menuData';
import { ADMIN_EMAIL } from '../data/storeDefaults';
import type { MenuItem } from '../types';
import { resolveDishImage } from '../utils/dishImageMapper';

const CACHE_TTL_MS = 10 * 60 * 1000;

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

function isCurrentUserVerifiedAdmin(): boolean {
  const u = auth.currentUser;
  return Boolean(u && u.emailVerified && u.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase());
}

const STATIC_IMAGE_BY_ID = new Map(
  STATIC_MENU_ITEMS.map((item) => [item.id, item.image])
);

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
        : STATIC_IMAGE_BY_ID.get(item.id) ||
          resolveDishImage(item.name, item.category, rawImg);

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
  const hasSultanItems = items.some((i) => SULTAN_CATEGORY_IDS.has(i.category) && !i.id.startsWith('pz-'));
  const hasLegacyPizza = items.some((i) => i.id.startsWith('pz-') || i.category === 'pizza' || i.category === 'skillets');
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

export async function ensureMenuSeededInFirestore(currentItems: MenuItem[] = STATIC_MENU_ITEMS): Promise<void> {
  if (!isCurrentUserVerifiedAdmin()) return;
  try {
    const snap = await getDocsWithTimeout(query(collection(db, 'menu_items'), limit(10)), 3500);
    if (snap.size < 5 && currentItems.length >= 5) {
      await seedMenuItemsToFirestore(currentItems);
    }
  } catch {}
}

export async function seedMenuItemsToFirestore(items: MenuItem[]): Promise<boolean> {
  if (!isCurrentUserVerifiedAdmin()) return false;
  try {
    try {
      const existingSnap = await getDocsWithTimeout(query(collection(db, 'menu_items'), limit(250)), 3500);
      const batchDelete = writeBatch(db);
      let deleteCount = 0;
      const validIds = new Set(items.map((i) => i.id));
      existingSnap.forEach((d) => {
        if (!validIds.has(d.id)) {
          batchDelete.delete(d.ref);
          deleteCount++;
        }
      });
      if (deleteCount > 0) {
        await batchDelete.commit();
      }
    } catch {}

    const batchSize = 350;
    for (let i = 0; i < items.length; i += batchSize) {
      const chunk = items.slice(i, i + batchSize);
      const batch = writeBatch(db);
      chunk.forEach((item) => {
        const itemRef = doc(db, 'menu_items', item.id);
        batch.set(
          itemRef,
          {
            ...item,
            available: item.available !== false,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      });
      await batch.commit();
    }
    return true;
  } catch (err) {
    console.warn('Batch seed to Firestore error:', err);
    return false;
  }
}

async function getDocsWithTimeout(colRef: any, timeoutMs = 4000) {
  return Promise.race([
    getDocs(colRef),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Firestore connection timeout')), timeoutMs)
    ),
  ]);
}

export async function fetchMenuItems(): Promise<MenuItem[]> {
  const cached = getCachedItems();
  const isFresh = cached && Date.now() - lastFetchTimestamp < CACHE_TTL_MS;

  if (cached && isFresh) {
    return cached;
  }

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
        if (isCurrentUserVerifiedAdmin()) {
          seedMenuItemsToFirestore(STATIC_MENU_ITEMS).catch(() => {});
        }
        return STATIC_MENU_ITEMS;
      }
      const sanitized = enforceStaticImages(items);
      saveToCache(sanitized);
      return sanitized;
    } else {
      saveToCache(STATIC_MENU_ITEMS);
      if (isCurrentUserVerifiedAdmin()) {
        seedMenuItemsToFirestore(STATIC_MENU_ITEMS).catch(() => {});
      }
      return STATIC_MENU_ITEMS;
    }
  } catch {
    saveToCache(STATIC_MENU_ITEMS);
    return STATIC_MENU_ITEMS;
  }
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

function notifyListeners(items: MenuItem[]) {
  updateListeners.forEach((listener) => {
    try {
      listener(items);
    } catch {}
  });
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

export async function addMenuItem(item: MenuItem): Promise<boolean> {
  try {
    const normalized: MenuItem = {
      ...item,
      available: item.available !== false,
      updatedAt: new Date().toISOString(),
    };
    const current = await fetchMenuItems();
    await ensureMenuSeededInFirestore(current);
    const exists = current.some((i) => i.id === normalized.id);
    const updated = exists
      ? current.map((i) => (i.id === normalized.id ? normalized : i))
      : [normalized, ...current];

    saveToCache(updated);
    notifyListeners(updated);

    if (isCurrentUserVerifiedAdmin()) {
      const itemRef = doc(db, 'menu_items', normalized.id);
      await setDoc(itemRef, normalized, { merge: true });
    }
    return true;
  } catch (err) {
    console.error('Error adding menu item:', err);
    return false;
  }
}

export async function updateMenuItem(item: MenuItem): Promise<boolean> {
  try {
    const normalized: MenuItem = {
      ...item,
      updatedAt: new Date().toISOString(),
    };
    const current = await fetchMenuItems();
    await ensureMenuSeededInFirestore(current);
    const updated = current.map((i) => (i.id === normalized.id ? { ...i, ...normalized } : i));

    saveToCache(updated);
    notifyListeners(updated);

    if (isCurrentUserVerifiedAdmin()) {
      const itemRef = doc(db, 'menu_items', normalized.id);
      await setDoc(itemRef, normalized, { merge: true });
    }
    return true;
  } catch (err) {
    console.error('Error updating menu item:', err);
    return false;
  }
}

export async function deleteMenuItem(itemId: string): Promise<boolean> {
  try {
    const current = await fetchMenuItems();
    await ensureMenuSeededInFirestore(current);
    const updated = current.filter((i) => i.id !== itemId);

    saveToCache(updated);
    notifyListeners(updated);

    if (isCurrentUserVerifiedAdmin()) {
      const itemRef = doc(db, 'menu_items', itemId);
      await deleteDoc(itemRef);
    }
    return true;
  } catch (err) {
    console.error('Error deleting menu item:', err);
    return false;
  }
}

export async function resetMenuToOriginal(): Promise<MenuItem[]> {
  try {
    saveToCache(STATIC_MENU_ITEMS);
    notifyListeners(STATIC_MENU_ITEMS);
    await seedMenuItemsToFirestore(STATIC_MENU_ITEMS);
    return STATIC_MENU_ITEMS;
  } catch {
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
        if (isCurrentUserVerifiedAdmin()) {
          seedMenuItemsToFirestore(STATIC_MENU_ITEMS).catch(() => {});
        }
        return STATIC_MENU_ITEMS;
      }
      const sanitized = enforceStaticImages(items);
      saveToCache(sanitized);
      return sanitized;
    } else {
      saveToCache(STATIC_MENU_ITEMS);
      if (isCurrentUserVerifiedAdmin()) {
        seedMenuItemsToFirestore(STATIC_MENU_ITEMS).catch(() => {});
      }
      return STATIC_MENU_ITEMS;
    }
  } catch {
    const cached = getCachedItems();
    return cached && cached.length > 0 ? cached : STATIC_MENU_ITEMS;
  }
}
