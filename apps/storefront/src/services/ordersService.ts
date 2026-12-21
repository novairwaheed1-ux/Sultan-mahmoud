import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  limit,
} from 'firebase/firestore';
import {
  apiUrl,
  auth,
  db,
  decryptSensitiveObject,
  encryptSensitiveObject,
  getOptionalFirebaseToken,
  maskAddress,
  maskEmail,
  maskPhone,
  stripUndefined,
  type ClientEncryptedEnvelope,
  type OrderLocation,
  type OrderRecord,
  type OrderStatusHistoryEntry,
} from '@sultan/shared';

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
    const res = await fetch(apiUrl('/api/orders/seal'), {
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
    // Backend seal optional fallback to Firestore
  }

  const resolvedDeliveryCode = serverSealData?.deliveryCode || order.deliveryCode || null;
  const resolvedLocation = serverSealData?.location ?? order.location ?? null;
  if (resolvedDeliveryCode) order.deliveryCode = resolvedDeliveryCode;
  if (resolvedLocation) order.location = resolvedLocation;

  const firstWordName = (order.customerName || 'عميل').trim().split(/\s+/)[0];
  const safeNameLabel = encryptedClientEnvelope
    ? `${firstWordName} (محمي)`
    : sensitivePii.customerName;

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
    paymentRejectionReason:
      order.paymentRejectionReason || order.paymentDetails?.rejectionReason || undefined,
    transactionId: order.paymentDetails?.transactionId || null,
    userEmail: maskEmail(order.userEmail || ''),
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
}

export async function decryptOrderRecord<T extends Record<string, any>>(rawOrder: T): Promise<T> {
  if (!rawOrder) return rawOrder;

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
    updatedBy: auth.currentUser?.email || 'customer',
  };

  (async () => {
    try {
      const authToken = await getOptionalFirebaseToken();
      if (authToken) {
        await fetch(apiUrl(`/api/orders/${encodeURIComponent(orderId)}/status`), {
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
      } catch {}
    }
    console.warn('Could not update order status in Firestore:', error);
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
      const res = await fetch(apiUrl('/api/orders/my'), {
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
    const decryptedDocs = await Promise.all(rawDocs.map((d) => decryptOrderRecord(d)));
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
        orderNumber: Number(
          d.numericOrderNumber || String(d.orderNumber || '').replace(/\D/g, '') || 0
        ),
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
  const encryptedPhone = await encryptSensitiveObject({ phone: cleaned }, `user:${uid}`);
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
