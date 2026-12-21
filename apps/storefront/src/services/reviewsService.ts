import {
  addDoc,
  collection,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  type CustomerReview,
} from '@sultan/shared';

export type { CustomerReview };

export const REVIEWS_RESET_EPOCH = '2026-12-19T17:35:00.000Z';

function isPostResetReview(review: CustomerReview): boolean {
  if (!review.createdAt || typeof review.createdAt !== 'string') return false;
  return review.createdAt >= REVIEWS_RESET_EPOCH;
}

export async function submitReviewToFirestore(review: CustomerReview): Promise<boolean> {
  const uid = auth.currentUser?.uid || review.userId;
  if (!uid) {
    throw new Error('AUTH_REQUIRED');
  }

  const cleanName = (review.customerName || '').trim().slice(0, 100);
  const cleanComment = (review.comment || '').trim().slice(0, 600);
  const cleanDish = (review.dishName || 'تجربة عامة في مطعم السلطان محمود').trim().slice(0, 140);
  const cleanRating = Math.min(5, Math.max(1, Math.round(review.rating)));

  if (!cleanName || !cleanComment) {
    throw new Error('INVALID_REVIEW');
  }

  try {
    await addDoc(collection(db, 'reviews'), {
      userId: uid,
      userEmail: auth.currentUser?.email || review.userEmail || '',
      customerName: cleanName,
      rating: cleanRating,
      comment: cleanComment,
      dishId: review.dishId || 'general',
      dishName: cleanDish,
      createdAt: new Date().toISOString(),
      createdAtServer: serverTimestamp(),
      verified: true,
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'reviews');
  }
}

export function subscribeToReviews(onUpdate: (reviews: CustomerReview[]) => void): () => void {
  try {
    const q = query(collection(db, 'reviews'), orderBy('createdAtServer', 'desc'), limit(80));
    return onSnapshot(
      q,
      (snapshot) => {
        const results: CustomerReview[] = [];
        snapshot.forEach((docSnap) => {
          const item = { id: docSnap.id, ...(docSnap.data() as any) } as CustomerReview;
          if (isPostResetReview(item)) {
            results.push(item);
          }
        });
        onUpdate(results);
      },
      (error) => {
        console.warn('Reviews listener notice:', error?.message || error);
      }
    );
  } catch {
    return () => {};
  }
}

export async function getRecentReviews(): Promise<CustomerReview[]> {
  try {
    const q = query(collection(db, 'reviews'), orderBy('createdAtServer', 'desc'), limit(80));
    const snapshot = await getDocs(q);
    const results: CustomerReview[] = [];
    snapshot.forEach((docSnap) => {
      const item = { id: docSnap.id, ...(docSnap.data() as any) } as CustomerReview;
      if (isPostResetReview(item)) {
        results.push(item);
      }
    });
    return results;
  } catch (error) {
    console.warn('Error fetching reviews:', error);
    return [];
  }
}
