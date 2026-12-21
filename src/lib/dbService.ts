import {
  collection,
  doc,
  setDoc,
  updateDoc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  serverTimestamp,
  query,
  orderBy,
  limit,
  where,
  getDocs,
  addDoc,
  deleteDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import type {
  OrderLocation,
  OrderRecord,
  OrderStatusHistoryEntry,
  PaymentDetails,
} from '../types';
import { ADMIN_EMAIL } from '../data/storeDefaults';
import {
  encryptSensitiveObject,
  decryptSensitiveObject,
  maskPhone,
  maskAddress,
  maskEmail,
  type ClientEncryptedEnvelope,
} from '../utils/cryptoService';
import { getAdminBearerToken } from '../utils/adminAuth';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
if (typeof window !== 'undefined') {
  testConnection();
}

export interface CustomerReview {
  id?: string;
  userId?: string;
  userEmail?: string;
  customerName: string;
  rating: number;
  comment: string;
  dishId?: string;
  dishName?: string;
  createdAt?: string;
  verified?: boolean;
}

export interface KitchenInfo {
  isOpen: boolean;
  statusLabel: string;
  avgPrepMinutes: number;
  deliveryMinutes: number;
  phone: string;
  address: string;
  branch: string;
}

const DEFAULT_KITCHEN_INFO: KitchenInfo = {
  isOpen: true,
  statusLabel: 'المطبخ يستقبل الطلبات الآن طازجة وسريعة',
  avgPrepMinutes: 15,
  deliveryMinutes: 30,
  phone: '01097646318',
  address: 'ديروط - ميدان أبو جيل',
  branch: 'مطعم السلطان محمود السوري - ديروط',
};

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    });
    return out as T;
  }
  return value;
}

export async function getOptionalFirebaseToken(): Promise<string | null> {
  try {
    if (auth.currentUser) {
      return await auth.currentUser.getIdToken();
    }
  } catch {}
  return null;
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  received: 'تم استلام الطلب',
  preparing: 'جاري التحضير',
  on_the_way: 'في الطريق',
  delivered: 'تم التوصيل',
  cancelled: 'تم الإلغاء',
};

export async function syncOrderToFirestore(
  order: OrderRecord,
  idempotencyKey?: string
): Promise<string> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid) {
    throw new Error('AUTH_REQUIRED');
  }
  try {
    const orderDocId = order.id || `ord_${Date.now()}`;
    const orderRef = doc(db, 'orders', orderDocId);
    const resolvedAddress =
      order.orderType === 'pickup'
        ? order.address?.trim() || 'استلام من المطعم — فرع ديروط ميدان أبو جيل'
        : order.address;

    const sensitivePii = {
      customerName: order.customerName || 'عميل السلطان محمود',
      phone: order.phone,
      address: resolvedAddress,
      notes: order.notes || '',
      floorApartment: order.floorApartment || '',
      location: order.location || null,
      userEmail: order.userEmail || null,
      paymentDetails: order.paymentDetails || null,
      deliveryCode: order.deliveryCode || null,
    };

    const [encryptedClientEnvelope, fbToken] = await Promise.all([
      encryptSensitiveObject(sensitivePii, 'orders_pii'),
      getOptionalFirebaseToken(),
    ]);

    let serverSealData: {
      serverEnvelope?: unknown;
      integrityHash?: string;
      deliveryCode?: string;
      location?: OrderLocation | null;
      subtotal?: number;
      discountTotal?: number;
      deliveryFee?: number;
      grandTotal?: number;
    } | null = null;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (fbToken) {
        headers.Authorization = `Bearer ${fbToken}`;
      }
      const res = await fetch('/api/orders/seal', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          idempotencyKey: idempotencyKey || orderDocId,
          orderId: orderDocId,
          orderNumber: order.orderNumber,
          orderType: order.orderType || 'delivery',
          customerName: sensitivePii.customerName,
          phone: sensitivePii.phone,
          address: sensitivePii.address,
          floorApartment: sensitivePii.floorApartment,
          notes: sensitivePii.notes,
          location: order.location || null,
          userEmail: auth.currentUser?.email || sensitivePii.userEmail,
          items: order.items,
          status: order.status || 'preparing',
          paymentMethod: order.paymentMethod,
          paymentStatus:
            order.paymentStatus ||
            (order.paymentDetails?.type === 'bank_transfer' ||
            order.paymentMethod.includes('تحويل') ||
            order.paymentMethod.includes('فيزا')
              ? 'pending_verification'
              : 'cash_on_delivery'),
          createdAtIso: order.createdAt,
          formattedDate: order.formattedDate,
          paymentDetails: order.paymentDetails || null,
        }),
      });
      if (res.ok) {
        serverSealData = await res.json();
      }
    } catch {
      // Backend fallback still proceeds to Firestore persistence
    }

    const resolvedDeliveryCode = serverSealData?.deliveryCode || order.deliveryCode || null;
    const resolvedLocation = serverSealData?.location ?? order.location ?? null;
    if (resolvedDeliveryCode) {
      order.deliveryCode = resolvedDeliveryCode;
    }
    if (resolvedLocation) {
      order.location = resolvedLocation;
    }

    const firstWordName = (order.customerName || 'عميل').trim().split(/\s+/)[0];
    const safeNameLabel = encryptedClientEnvelope ? `${firstWordName} (محمي)` : sensitivePii.customerName;

    const initialStatus = order.status || 'preparing';
    const initialHistory: OrderStatusHistoryEntry[] = order.statusHistory || [
      {
        status: initialStatus,
        timestamp: order.createdAt || new Date().toISOString(),
        label: ORDER_STATUS_LABELS[initialStatus] || 'جاري التحضير',
      },
    ];

    const payload = stripUndefined({
      orderNumber: String(order.orderNumber),
      numericOrderNumber: order.orderNumber,
      deliveryCode: resolvedDeliveryCode,
      userId: currentUid,
      orderType: order.orderType || 'delivery',
      customerName: safeNameLabel,
      phone: encryptedClientEnvelope ? maskPhone(order.phone) : order.phone,
      address: encryptedClientEnvelope ? maskAddress(resolvedAddress) : resolvedAddress,
      floorApartment: order.floorApartment ? '***' : undefined,
      notes: order.notes || undefined,
      location: resolvedLocation,
      items: order.items,
      itemsCount: order.itemsCount || order.items.length,
      subtotal: serverSealData?.subtotal ?? order.subtotal,
      discountTotal: serverSealData?.discountTotal ?? order.discountTotal ?? 0,
      appliedOfferTitle: order.appliedOfferTitle || undefined,
      deliveryFee: serverSealData?.deliveryFee ?? order.deliveryFee,
      grandTotal: serverSealData?.grandTotal ?? order.grandTotal,
      status: initialStatus,
      statusHistory: initialHistory,
      paymentMethod: order.paymentMethod,
      paymentStatus:
        order.paymentStatus ||
        (order.paymentDetails?.type === 'bank_transfer' ||
        order.paymentMethod.includes('تحويل') ||
        order.paymentMethod.includes('فيزا')
          ? 'pending_verification'
          : 'cash_on_delivery'),
      paymentDetails: order.paymentDetails
        ? {
            type: order.paymentDetails.type,
            status: order.paymentDetails.status,
            transferMethodLabel: order.paymentDetails.transferMethodLabel || null,
            transferReference: order.paymentDetails.transferReference || null,
            proofImage:
              order.paymentDetails.proofImage && order.paymentDetails.proofImage.length <= 200000
                ? order.paymentDetails.proofImage
                : null,
            uploadedAt: order.paymentDetails.uploadedAt || null,
            paidAt: order.paymentDetails.paidAt || null,
            rejectionReason: order.paymentDetails.rejectionReason || null,
            verifiedAt: order.paymentDetails.verifiedAt || null,
            verifiedBy: order.paymentDetails.verifiedBy || null,
            transactionId: order.paymentDetails.transactionId || null,
          }
        : null,
      paymentRejectionReason: order.paymentRejectionReason || order.paymentDetails?.rejectionReason || undefined,
      transactionId: order.paymentDetails?.transactionId || null,
      userEmail: maskEmail(order.userEmail),
      isEncrypted: Boolean(encryptedClientEnvelope || serverSealData?.serverEnvelope),
      encryptionAlg: 'AES-256-GCM',
      encryptedClientEnvelope: encryptedClientEnvelope || null,
      serverSealedEnvelope: serverSealData?.serverEnvelope || null,
      integrityHash: serverSealData?.integrityHash || null,
      createdAtIso: order.createdAt,
      formattedDate: order.formattedDate,
      createdAtServer: serverTimestamp(),
      clientTimestamp: Date.now(),
      branch: 'ديروط - ميدان أبو جيل',
    });

    await setDoc(orderRef, payload, { merge: true });
    return orderDocId;
  } catch (error) {
    console.error('Firestore order sync error:', error);
    throw error;
  }
}

export async function decryptOrderRecord<T extends Record<string, any>>(
  rawOrder: T,
  preferAdminUnseal = false
): Promise<T> {
  if (!rawOrder) return rawOrder;

  if (preferAdminUnseal && rawOrder.serverSealedEnvelope) {
    const authToken = getAdminBearerToken() || (await getOptionalFirebaseToken());
    if (authToken) {
      try {
        const res = await fetch('/api/orders/unseal', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ envelope: rawOrder.serverSealedEnvelope }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.ok && json?.data) {
            return {
              ...rawOrder,
              deliveryCode: json.data.deliveryCode || rawOrder.deliveryCode,
              location: json.data.location || rawOrder.location,
              customerName: json.data.customerName || rawOrder.customerName,
              phone: json.data.phone || rawOrder.phone,
              address: json.data.address || rawOrder.address,
              floorApartment:
                json.data.floorApartment ||
                (rawOrder.floorApartment === '***' ? '' : rawOrder.floorApartment),
              notes: json.data.notes || rawOrder.notes,
              userEmail: json.data.userEmail || rawOrder.userEmail,
              paymentDetails: json.data.paymentDetails || rawOrder.paymentDetails,
            };
          }
        }
      } catch {}
    }
  }

  if (rawOrder.encryptedClientEnvelope) {
    const decrypted = await decryptSensitiveObject<{
      customerName?: string;
      phone?: string;
      address?: string;
      floorApartment?: string;
      notes?: string;
      location?: OrderLocation | null;
      deliveryCode?: string | null;
      userEmail?: string;
      paymentDetails?: unknown;
    }>(rawOrder.encryptedClientEnvelope as ClientEncryptedEnvelope, 'orders_pii');

    if (decrypted) {
      return {
        ...rawOrder,
        deliveryCode: decrypted.deliveryCode || rawOrder.deliveryCode,
        location: decrypted.location || rawOrder.location,
        customerName: decrypted.customerName || rawOrder.customerName,
        phone: decrypted.phone || rawOrder.phone,
        address: decrypted.address || rawOrder.address,
        floorApartment:
          decrypted.floorApartment ||
          (rawOrder.floorApartment === '***' ? '' : rawOrder.floorApartment),
        notes: decrypted.notes || rawOrder.notes,
        userEmail: decrypted.userEmail || rawOrder.userEmail,
        paymentDetails: decrypted.paymentDetails || rawOrder.paymentDetails,
      };
    }
  }

  return rawOrder;
}

export async function decryptOrderList<T extends Record<string, any>>(
  orders: T[],
  preferAdminUnseal = false
): Promise<T[]> {
  return Promise.all(orders.map((ord) => decryptOrderRecord(ord, preferAdminUnseal)));
}

export async function updateOrderStatusInFirestore(
  orderId: string,
  status: OrderRecord['status'],
  fallbackOrder?: OrderRecord | null,
  existingHistory?: OrderStatusHistoryEntry[]
): Promise<boolean> {
  if (!orderId) return false;
  const orderRef = doc(db, 'orders', orderId);

  const historyEntry: OrderStatusHistoryEntry = {
    status,
    timestamp: new Date().toISOString(),
    label: ORDER_STATUS_LABELS[status] || status,
    updatedBy: auth.currentUser?.email || 'system',
  };

  // Notify backend order vault in parallel
  (async () => {
    try {
      const authToken = getAdminBearerToken() || (await getOptionalFirebaseToken());
      if (authToken) {
        await fetch(`/api/orders/${encodeURIComponent(orderId)}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ status }),
        });
      }
    } catch {}
  })();

  try {
    const nextHistory = Array.isArray(existingHistory)
      ? [...existingHistory.slice(-15), historyEntry]
      : [historyEntry];

    await updateDoc(orderRef, {
      status,
      statusHistory: nextHistory,
      updatedAtServer: serverTimestamp(),
      updatedAtIso: new Date().toISOString(),
    });
    return true;
  } catch (error) {
    if (fallbackOrder) {
      try {
        await syncOrderToFirestore({ ...fallbackOrder, id: orderId, status });
        return true;
      } catch (syncErr) {
        console.warn('Could not fallback-sync order status:', syncErr);
      }
    }
    console.warn('Could not update order status in Firestore:', error);
    return false;
  }
}

export async function updateOrderPaymentStatusInFirestore(
  orderId: string,
  paymentStatus: 'paid' | 'rejected' | 'pending_verification',
  reason?: string,
  fallbackOrder?: OrderRecord | null,
  existingPaymentDetails?: PaymentDetails | null
): Promise<boolean> {
  if (!orderId) return false;
  const orderRef = doc(db, 'orders', orderId);
  const nowIso = new Date().toISOString();
  const cleanReason = (reason || '').trim().slice(0, 300);

  const nextPaymentDetails: PaymentDetails = {
    ...(existingPaymentDetails || { type: 'bank_transfer', status: paymentStatus }),
    type: existingPaymentDetails?.type || 'bank_transfer',
    status: paymentStatus,
    verifiedAt: nowIso,
    verifiedBy: auth.currentUser?.email || ADMIN_EMAIL,
    ...(paymentStatus === 'paid'
      ? { paidAt: nowIso, rejectionReason: undefined }
      : paymentStatus === 'rejected'
      ? {
          rejectionReason:
            cleanReason || 'لم يتم التحقق من صحة إيصال التحويل، يرجى التواصل مع الإدارة.',
        }
      : { rejectionReason: undefined }),
  };

  // Sync with backend encrypted vault in parallel
  (async () => {
    try {
      const authToken = getAdminBearerToken() || (await getOptionalFirebaseToken());
      if (authToken) {
        await fetch(`/api/orders/${encodeURIComponent(orderId)}/payment`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ paymentStatus, reason: cleanReason }),
        });
      }
    } catch {}
  })();

  try {
    await updateDoc(orderRef, {
      paymentStatus,
      paymentRejectionReason:
        paymentStatus === 'rejected' ? nextPaymentDetails.rejectionReason || null : null,
      paymentDetails: stripUndefined({
        ...nextPaymentDetails,
        proofImage:
          nextPaymentDetails.proofImage && nextPaymentDetails.proofImage.length <= 200000
            ? nextPaymentDetails.proofImage
            : null,
      }),
      updatedAtServer: serverTimestamp(),
      updatedAtIso: nowIso,
    });
    return true;
  } catch (error) {
    if (fallbackOrder) {
      try {
        await syncOrderToFirestore({
          ...fallbackOrder,
          id: orderId,
          paymentStatus,
          paymentRejectionReason: nextPaymentDetails.rejectionReason,
          paymentDetails: nextPaymentDetails,
        });
        return true;
      } catch (syncErr) {
        console.warn('Could not fallback-sync payment status:', syncErr);
      }
    }
    console.warn('Could not update payment status in Firestore:', error);
    return false;
  }
}

export async function fetchUserOrdersFromDatabase(
  uid: string,
  userEmail?: string | null
): Promise<OrderRecord[]> {
  if (!uid) return [];
  const merged = new Map<string, OrderRecord>();

  try {
    const fbToken = await getOptionalFirebaseToken();
    if (fbToken) {
      const res = await fetch('/api/orders/my', {
        headers: {
          Authorization: `Bearer ${fbToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.ok && Array.isArray(json.orders)) {
          for (const ord of json.orders) {
            if (ord?.id) merged.set(ord.id, ord as OrderRecord);
          }
        }
      }
    }
  } catch {}

  try {
    const q = query(collection(db, 'orders'), where('userId', '==', uid), limit(30));
    const snap = await getDocs(q);
    const rawDocs: Record<string, any>[] = [];
    snap.forEach((docSnap) => {
      rawDocs.push({ id: docSnap.id, ...(docSnap.data() as any) });
    });
    const decryptedDocs = await decryptOrderList(rawDocs);
    for (const d of decryptedDocs) {
      const createdAtIso = d.createdAtIso || d.createdAt || new Date().toISOString();
      const formattedDate =
        d.formattedDate ||
        new Intl.DateTimeFormat('ar-EG', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date(createdAtIso));

      const normalized: OrderRecord = {
        id: d.id,
        orderNumber: Number(d.numericOrderNumber || String(d.orderNumber || '').replace(/\D/g, '') || 0),
        deliveryCode: d.deliveryCode || undefined,
        location: d.location || undefined,
        orderType: d.orderType === 'pickup' ? 'pickup' : 'delivery',
        createdAt: createdAtIso,
        formattedDate,
        items: Array.isArray(d.items) ? d.items : [],
        itemsCount: Number(d.itemsCount || (Array.isArray(d.items) ? d.items.length : 0)),
        subtotal: Number(d.subtotal || 0),
        discountTotal: Number(d.discountTotal || 0),
        appliedOfferTitle: d.appliedOfferTitle || undefined,
        deliveryFee: Number(d.deliveryFee || 0),
        grandTotal: Number(d.grandTotal || 0),
        status: d.status || 'preparing',
        statusHistory: Array.isArray(d.statusHistory) ? d.statusHistory : undefined,
        customerName: d.customerName || 'عميل السلطان محمود',
        phone: d.phone || '',
        address: d.address || '',
        floorApartment: d.floorApartment && d.floorApartment !== '***' ? d.floorApartment : undefined,
        notes: d.notes || undefined,
        paymentMethod: d.paymentMethod || 'الدفع نقداً عند الاستلام',
        paymentStatus: d.paymentStatus || 'cash_on_delivery',
        paymentDetails: d.paymentDetails || undefined,
        userEmail: d.userEmail || userEmail || undefined,
        isGuest: false,
      };
      merged.set(normalized.id, normalized);
    }
  } catch (err) {
    console.warn('Firestore user orders query notice:', err);
  }

  return Array.from(merged.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function fetchUserSavedPhone(uid: string): Promise<string | null> {
  if (!uid) return null;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, any>;
    if (data?.encryptedPhoneEnvelope) {
      const dec = await decryptSensitiveObject<{ phone?: string }>(
        data.encryptedPhoneEnvelope as ClientEncryptedEnvelope,
        `user:${uid}`
      );
      if (dec?.phone) return dec.phone;
    }
    if (typeof data?.phone === 'string' && !data.phone.includes('*')) {
      return data.phone;
    }
  } catch {}
  return null;
}

export async function saveUserSavedPhone(uid: string, phone: string): Promise<void> {
  if (!uid || !phone) return;
  const cleaned = phone.trim();
  if (!cleaned) return;
  const encryptedPhone = await encryptSensitiveObject(
    { phone: cleaned },
    `user:${uid}`
  );
  await setDoc(
    doc(db, 'users', uid),
    {
      phone: maskPhone(cleaned),
      encryptedPhoneEnvelope: encryptedPhone || null,
      encryptionAlg: 'AES-256-GCM',
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}

export function subscribeToLiveOrder(
  orderId: string,
  onUpdate: (data: any) => void,
  onError?: (err: unknown) => void
): () => void {
  try {
    const orderRef = doc(db, 'orders', orderId);
    return onSnapshot(
      orderRef,
      async (snapshot) => {
        if (snapshot.exists()) {
          const decrypted = await decryptOrderRecord({ id: snapshot.id, ...snapshot.data() });
          onUpdate(decrypted);
        }
      },
      (err) => {
        console.warn('Live order listener warning:', err);
        onError?.(err);
      }
    );
  } catch (err) {
    console.warn('Could not attach live order listener:', err);
    onError?.(err);
    return () => {};
  }
}

export function subscribeToAllOrders(
  onUpdate: (orders: any[]) => void,
  onError?: (err: unknown) => void
): () => void {
  let disposed = false;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let unsubscribeSnapshot: (() => void) | null = null;

  const fetchAdminOrdersFromBackend = async (): Promise<boolean> => {
    try {
      const authToken = getAdminBearerToken() || (await getOptionalFirebaseToken());
      if (!authToken) return false;
      const res = await fetch('/api/admin/orders', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const json = await res.json();
        if (!disposed && json?.ok && Array.isArray(json.orders)) {
          onUpdate(json.orders);
          return true;
        }
      }
    } catch {}
    return false;
  };

  const ensureBackendPolling = () => {
    if (disposed || pollTimer) return;
    pollTimer = setInterval(() => {
      void fetchAdminOrdersFromBackend();
    }, 12_000);
  };

  try {
    const q = query(collection(db, 'orders'), orderBy('clientTimestamp', 'desc'), limit(60));
    unsubscribeSnapshot = onSnapshot(
      q,
      async (snapshot) => {
        const list: any[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...(docSnap.data() as any) });
        });
        const decrypted = await decryptOrderList(list, true);
        if (!disposed) {
          onUpdate(decrypted);
        }
      },
      async (err) => {
        console.warn('All orders listener warning:', err);
        const ok = await fetchAdminOrdersFromBackend();
        ensureBackendPolling();
        if (!ok) {
          onError?.(err);
        }
      }
    );
  } catch (err) {
    console.warn('Could not attach all orders listener:', err);
    void fetchAdminOrdersFromBackend();
    ensureBackendPolling();
    onError?.(err);
  }

  return () => {
    disposed = true;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (unsubscribeSnapshot) {
      unsubscribeSnapshot();
      unsubscribeSnapshot = null;
    }
  };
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

  const reviewsCol = collection(db, 'reviews');
  try {
    await addDoc(reviewsCol, {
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

export const REVIEWS_RESET_EPOCH = '2026-12-19T17:35:00.000Z';

function isPostResetReview(review: CustomerReview): boolean {
  if (!review.createdAt || typeof review.createdAt !== 'string') return false;
  return review.createdAt >= REVIEWS_RESET_EPOCH;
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

export async function deleteReviewFromFirestore(reviewId: string): Promise<boolean> {
  if (!reviewId) return false;
  const user = auth.currentUser;
  if (!user || !user.emailVerified || user.email?.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
    throw new Error('ADMIN_REQUIRED');
  }
  try {
    await deleteDoc(doc(db, 'reviews', reviewId));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `reviews/${reviewId}`);
  }
}

export async function purgeLegacyReviewsInFirestore(): Promise<number> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || user.email?.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
    return 0;
  }
  try {
    const snap = await getDocs(collection(db, 'reviews'));
    if (snap.empty) return 0;
    const legacyDocs = snap.docs.filter((d) => {
      const data = d.data() as CustomerReview;
      return !isPostResetReview(data);
    });
    if (legacyDocs.length === 0) return 0;
    for (let i = 0; i < legacyDocs.length; i += 400) {
      const chunk = legacyDocs.slice(i, i + 400);
      const batch = writeBatch(db);
      chunk.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    return legacyDocs.length;
  } catch {
    return 0;
  }
}

export async function purgeAllReviewsInFirestore(): Promise<{ deleted: number; ok: boolean }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || user.email?.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
    throw new Error('ADMIN_REQUIRED');
  }
  try {
    const snap = await getDocs(collection(db, 'reviews'));
    if (snap.empty) return { deleted: 0, ok: true };
    const docs = snap.docs;
    let deleted = 0;
    for (let i = 0; i < docs.length; i += 400) {
      const chunk = docs.slice(i, i + 400);
      const batch = writeBatch(db);
      chunk.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      deleted += chunk.length;
    }
    return { deleted, ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'reviews');
  }
}

export async function getLiveKitchenMetrics(): Promise<KitchenInfo> {
  try {
    const kitchenRef = doc(db, 'meta', 'kitchen');
    const snap = await getDoc(kitchenRef);
    if (snap.exists()) {
      return { ...DEFAULT_KITCHEN_INFO, ...(snap.data() as any) };
    }
  } catch {}
  return DEFAULT_KITCHEN_INFO;
}
