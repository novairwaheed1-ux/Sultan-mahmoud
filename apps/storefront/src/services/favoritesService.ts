import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '@sultan/shared';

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
