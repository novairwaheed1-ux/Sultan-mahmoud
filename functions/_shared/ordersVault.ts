import { ADMIN_EMAIL } from '../../src/data/storeDefaults.ts';
import type {
  BackendEnv,
  ClaimedAdminHash,
  EncryptedEnvelope,
  ServerVaultOrder,
  VaultOrderStatus,
} from './types.ts';
import {
  constantTimeEqualStrings,
  decryptAES256GCM,
  encryptAES256GCM,
} from './crypto.ts';
import { isProductionRuntime } from './env.ts';
import {
  getOrderDocRest,
  patchOrderDocFieldsRest,
  queryOrdersRest,
} from './firebaseRest.ts';

// Local non-production / isolate fallback stores
const localOrdersVault = new Map<string, ServerVaultOrder>();
const localDeliveryIndex = new Map<number, string[]>();
const localIdempotencyCache = new Map<string, { orderId: string; createdAt: number; payload: unknown }>();
let localClaimedAdminCred: EncryptedEnvelope | null = null;

const KV_ORDER_TTL_SEC = 60 * 60 * 24 * 14; // 14 days
const KV_IDEMPOTENCY_TTL_SEC = 300; // 5 minutes

export async function getClaimedAdminCredential(
  env: BackendEnv
): Promise<EncryptedEnvelope | null> {
  if (env.SULTAN_KV) {
    try {
      const stored = (await env.SULTAN_KV.get(
        'admin:claimed_cred',
        'json'
      )) as EncryptedEnvelope | null;
      if (stored && stored.alg === 'AES-256-GCM') return stored;
    } catch {}
  }
  return localClaimedAdminCred;
}

export async function canClaimAdminPasscode(env: BackendEnv): Promise<boolean> {
  if (env.SULTAN_KV) return true;
  return !isProductionRuntime(env);
}

export async function saveClaimedAdminCredential(
  env: BackendEnv,
  cred: ClaimedAdminHash,
  encryptionKeyMaterial: string
): Promise<void> {
  const envelope = await encryptAES256GCM(cred, encryptionKeyMaterial, 'admin_credential_v1');
  if (env.SULTAN_KV) {
    await env.SULTAN_KV.put('admin:claimed_cred', JSON.stringify(envelope));
  }
  localClaimedAdminCred = envelope;
}

export async function getIdempotentSealResponse(
  env: BackendEnv,
  idempotencyKey: string
): Promise<unknown | null> {
  if (!idempotencyKey) return null;
  if (env.SULTAN_KV) {
    try {
      const hit = await env.SULTAN_KV.get(`idem:${idempotencyKey}`, 'json');
      if (hit) return hit;
    } catch {}
  }
  const prev = localIdempotencyCache.get(idempotencyKey);
  if (prev && Date.now() - prev.createdAt < KV_IDEMPOTENCY_TTL_SEC * 1000) {
    return prev.payload;
  }
  return null;
}

export async function saveIdempotentSealResponse(
  env: BackendEnv,
  idempotencyKey: string,
  orderId: string,
  payload: unknown
): Promise<void> {
  if (!idempotencyKey) return;
  if (env.SULTAN_KV) {
    try {
      await env.SULTAN_KV.put(`idem:${idempotencyKey}`, JSON.stringify(payload), {
        expirationTtl: KV_IDEMPOTENCY_TTL_SEC,
      });
    } catch {}
  }
  localIdempotencyCache.set(idempotencyKey, {
    orderId,
    createdAt: Date.now(),
    payload,
  });
  if (localIdempotencyCache.size > 500) {
    const oldest = localIdempotencyCache.keys().next().value;
    if (oldest) localIdempotencyCache.delete(oldest);
  }
}

export async function saveSealedOrderToVault(
  env: BackendEnv,
  order: ServerVaultOrder
): Promise<void> {
  localOrdersVault.set(order.id, order);
  if (localOrdersVault.size > 500) {
    const oldest = localOrdersVault.keys().next().value;
    if (oldest) localOrdersVault.delete(oldest);
  }

  if (Number.isFinite(order.orderNumber) && order.orderNumber > 0) {
    const prevIds = localDeliveryIndex.get(order.orderNumber) || [];
    localDeliveryIndex.set(
      order.orderNumber,
      [order.id, ...prevIds.filter((id) => id !== order.id)].slice(0, 5)
    );
    if (localDeliveryIndex.size > 500) {
      const oldestNum = localDeliveryIndex.keys().next().value;
      if (oldestNum !== undefined) localDeliveryIndex.delete(oldestNum);
    }
  }

  if (env.SULTAN_KV) {
    try {
      await env.SULTAN_KV.put(`order:${order.id}`, JSON.stringify(order), {
        expirationTtl: KV_ORDER_TTL_SEC,
      });
      const idxRaw = (await env.SULTAN_KV.get('orders:recent_ids', 'json')) as string[] | null;
      const nextIdx = [
        order.id,
        ...(Array.isArray(idxRaw) ? idxRaw.filter((id) => id !== order.id) : []),
      ].slice(0, 200);
      await env.SULTAN_KV.put('orders:recent_ids', JSON.stringify(nextIdx));

      if (Number.isFinite(order.orderNumber) && order.orderNumber > 0) {
        const delivIdxRaw = (await env.SULTAN_KV.get(
          `delivery_idx:${order.orderNumber}`,
          'json'
        )) as string[] | null;
        const nextDelivIdx = [
          order.id,
          ...(Array.isArray(delivIdxRaw) ? delivIdxRaw.filter((id) => id !== order.id) : []),
        ].slice(0, 5);
        await env.SULTAN_KV.put(
          `delivery_idx:${order.orderNumber}`,
          JSON.stringify(nextDelivIdx),
          { expirationTtl: KV_ORDER_TTL_SEC }
        );
      }
    } catch {}
  }
}

async function formatVaultOrderForOutput(
  entry: ServerVaultOrder,
  encryptionKeyMaterial: string,
  isUserView = false,
  fallbackEmail?: string
): Promise<Record<string, unknown> | null> {
  try {
    const pii = await decryptAES256GCM<Record<string, unknown>>(
      entry.serverEnvelope,
      encryptionKeyMaterial
    );
    return {
      id: entry.id,
      orderNumber: entry.orderNumber,
      deliveryCode:
        entry.deliveryCode ||
        (typeof pii.deliveryCode === 'string' ? pii.deliveryCode : undefined),
      orderType: entry.orderType,
      createdAt: entry.createdAtIso,
      formattedDate: entry.formattedDate,
      items: entry.items,
      itemsCount: entry.itemsCount,
      subtotal: entry.subtotal,
      discountTotal: entry.discountTotal,
      deliveryFee: entry.deliveryFee,
      grandTotal: entry.grandTotal,
      status: entry.status,
      statusHistory: entry.statusHistory,
      customerName: pii.customerName || '',
      phone: pii.phone || '',
      address: pii.address || '',
      floorApartment: pii.floorApartment || '',
      notes: pii.notes || '',
      location: entry.location || pii.location || undefined,
      paymentMethod: entry.paymentMethod,
      paymentStatus: entry.paymentStatus,
      paymentDetails: pii.paymentDetails || undefined,
      userEmail: pii.userEmail || fallbackEmail || undefined,
      ...(isUserView ? { isGuest: false } : {}),
      clientTimestamp: entry.clientTimestamp,
    };
  } catch {
    return null;
  }
}

async function formatFirestoreOrderDoc(
  doc: Record<string, unknown>,
  encryptionKeyMaterial: string,
  isUserView = false,
  fallbackEmail?: string
): Promise<Record<string, unknown>> {
  let pii: Record<string, unknown> | null = null;
  const envelope = doc.serverSealedEnvelope as EncryptedEnvelope | null | undefined;
  if (envelope && envelope.alg === 'AES-256-GCM' && envelope.tag) {
    try {
      pii = await decryptAES256GCM<Record<string, unknown>>(envelope, encryptionKeyMaterial);
    } catch {
      pii = null;
    }
  }

  const numericOrderNumber =
    Number(doc.numericOrderNumber) ||
    Number(String(doc.orderNumber || '').replace(/\D/g, '')) ||
    0;

  return {
    id: String(doc.id || ''),
    orderNumber: numericOrderNumber,
    deliveryCode:
      typeof doc.deliveryCode === 'string' && doc.deliveryCode.trim()
        ? doc.deliveryCode.trim().toUpperCase()
        : typeof pii?.deliveryCode === 'string'
        ? pii.deliveryCode.trim().toUpperCase()
        : undefined,
    orderType: doc.orderType === 'pickup' ? 'pickup' : 'delivery',
    createdAt: String(doc.createdAtIso || doc.createdAt || new Date().toISOString()),
    formattedDate: String(doc.formattedDate || ''),
    items: Array.isArray(doc.items) ? doc.items : [],
    itemsCount: Number(doc.itemsCount || (Array.isArray(doc.items) ? doc.items.length : 0)),
    subtotal: Number(doc.subtotal || 0),
    discountTotal: Number(doc.discountTotal || 0),
    deliveryFee: Number(doc.deliveryFee || 0),
    grandTotal: Number(doc.grandTotal || 0),
    status: String(doc.status || 'preparing'),
    statusHistory: Array.isArray(doc.statusHistory) ? doc.statusHistory : undefined,
    customerName: String(pii?.customerName || doc.customerName || 'عميل السلطان محمود'),
    phone: String(pii?.phone || doc.phone || ''),
    address: String(pii?.address || doc.address || ''),
    floorApartment: String(
      pii?.floorApartment || (doc.floorApartment === '***' ? '' : doc.floorApartment || '')
    ),
    notes: String(pii?.notes || doc.notes || ''),
    location: pii?.location || doc.location || undefined,
    paymentMethod: String(doc.paymentMethod || 'الدفع نقداً عند الاستلام'),
    paymentStatus: String(doc.paymentStatus || 'cash_on_delivery'),
    paymentDetails: pii?.paymentDetails || doc.paymentDetails || undefined,
    userEmail: pii?.userEmail || doc.userEmail || fallbackEmail || undefined,
    ...(isUserView ? { isGuest: false } : {}),
    clientTimestamp: Number(doc.clientTimestamp || 0),
  };
}

export async function listOrdersForAdmin(
  env: BackendEnv,
  encryptionKeyMaterial: string,
  callerFirebaseIdToken?: string
): Promise<Array<Record<string, unknown>>> {
  const merged = new Map<string, Record<string, unknown>>();

  // 1. Read persisted orders from Firestore REST when admin authenticated with Firebase token
  if (callerFirebaseIdToken) {
    const fsDocs = await queryOrdersRest(env, callerFirebaseIdToken, { limit: 80 });
    if (fsDocs) {
      for (const doc of fsDocs) {
        const formatted = await formatFirestoreOrderDoc(doc, encryptionKeyMaterial, false);
        if (formatted.id) merged.set(String(formatted.id), formatted);
      }
    }
  }

  // 2. Read from KV store if bound
  if (env.SULTAN_KV) {
    try {
      const idx = (await env.SULTAN_KV.get('orders:recent_ids', 'json')) as string[] | null;
      if (Array.isArray(idx) && idx.length > 0) {
        const entries = await Promise.all(
          idx.slice(0, 80).map((id) => env.SULTAN_KV!.get(`order:${id}`, 'json'))
        );
        for (const raw of entries) {
          const entry = raw as ServerVaultOrder | null;
          if (!entry?.id || merged.has(entry.id)) continue;
          const out = await formatVaultOrderForOutput(entry, encryptionKeyMaterial, false);
          if (out) merged.set(entry.id, out);
        }
      }
    } catch {}
  }

  // 3. Merge in-isolate entries (dev / newly sealed)
  for (const entry of localOrdersVault.values()) {
    if (merged.has(entry.id)) continue;
    const out = await formatVaultOrderForOutput(entry, encryptionKeyMaterial, false);
    if (out) merged.set(entry.id, out);
  }

  return Array.from(merged.values()).sort(
    (a, b) => Number(b.clientTimestamp || 0) - Number(a.clientTimestamp || 0)
  );
}

export async function listOrdersForUser(
  env: BackendEnv,
  encryptionKeyMaterial: string,
  uid: string,
  userEmail: string | undefined,
  callerFirebaseIdToken: string
): Promise<Array<Record<string, unknown>>> {
  const merged = new Map<string, Record<string, unknown>>();

  const fsDocs = await queryOrdersRest(env, callerFirebaseIdToken, { uid, limit: 40 });
  if (fsDocs) {
    for (const doc of fsDocs) {
      const formatted = await formatFirestoreOrderDoc(doc, encryptionKeyMaterial, true, userEmail);
      if (formatted.id) merged.set(String(formatted.id), formatted);
    }
  }

  if (env.SULTAN_KV) {
    try {
      const idx = (await env.SULTAN_KV.get('orders:recent_ids', 'json')) as string[] | null;
      if (Array.isArray(idx) && idx.length > 0) {
        const entries = await Promise.all(
          idx.slice(0, 80).map((id) => env.SULTAN_KV!.get(`order:${id}`, 'json'))
        );
        for (const raw of entries) {
          const entry = raw as ServerVaultOrder | null;
          if (!entry?.id || entry.uid !== uid || merged.has(entry.id)) continue;
          const out = await formatVaultOrderForOutput(
            entry,
            encryptionKeyMaterial,
            true,
            userEmail
          );
          if (out) merged.set(entry.id, out);
        }
      }
    } catch {}
  }

  for (const entry of localOrdersVault.values()) {
    if (entry.uid !== uid || merged.has(entry.id)) continue;
    const out = await formatVaultOrderForOutput(entry, encryptionKeyMaterial, true, userEmail);
    if (out) merged.set(entry.id, out);
  }

  return Array.from(merged.values()).sort(
    (a, b) => Number(b.clientTimestamp || 0) - Number(a.clientTimestamp || 0)
  );
}

async function loadVaultOrder(
  env: BackendEnv,
  orderId: string
): Promise<ServerVaultOrder | null> {
  if (localOrdersVault.has(orderId)) {
    return localOrdersVault.get(orderId)!;
  }
  if (env.SULTAN_KV) {
    try {
      const kvOrder = (await env.SULTAN_KV.get(
        `order:${orderId}`,
        'json'
      )) as ServerVaultOrder | null;
      if (kvOrder?.id) return kvOrder;
    } catch {}
  }
  return null;
}

export async function updateOrderStatusInVaultAndFirestore(
  env: BackendEnv,
  orderId: string,
  nextStatus: VaultOrderStatus,
  label: string,
  updatedBy: string,
  isAdmin: boolean,
  callerUid: string | undefined,
  callerFirebaseIdToken: string | undefined
): Promise<{
  found: boolean;
  forbidden: boolean;
  updated: boolean;
  status?: VaultOrderStatus;
  statusHistory?: unknown[];
}> {
  const existing = await loadVaultOrder(env, orderId);
  if (existing && !isAdmin && callerUid && existing.uid && existing.uid !== callerUid) {
    return { found: true, forbidden: true, updated: false };
  }

  const nowIso = new Date().toISOString();
  const historyEntry = {
    status: nextStatus,
    timestamp: nowIso,
    label,
    updatedBy,
  };

  if (existing) {
    existing.status = nextStatus;
    existing.statusHistory = [...(existing.statusHistory || []).slice(-15), historyEntry];
    await saveSealedOrderToVault(env, existing);
  }

  let firestoreUpdated = false;
  if (callerFirebaseIdToken) {
    const fsExisting = await getOrderDocRest(env, callerFirebaseIdToken, orderId);
    if (fsExisting) {
      if (!isAdmin && callerUid && fsExisting.userId && fsExisting.userId !== callerUid) {
        return { found: true, forbidden: true, updated: false };
      }
      const prevHist = Array.isArray(fsExisting.statusHistory) ? fsExisting.statusHistory : [];
      const nextHist = [...prevHist.slice(-15), historyEntry];
      firestoreUpdated = await patchOrderDocFieldsRest(env, callerFirebaseIdToken, orderId, {
        status: nextStatus,
        statusHistory: nextHist,
        updatedAtIso: nowIso,
      });
      if (!existing && firestoreUpdated) {
        return {
          found: true,
          forbidden: false,
          updated: true,
          status: nextStatus,
          statusHistory: nextHist,
        };
      }
    }
  }

  return {
    found: Boolean(existing || firestoreUpdated),
    forbidden: false,
    updated: Boolean(existing || firestoreUpdated),
    status: existing?.status || nextStatus,
    statusHistory: existing?.statusHistory || [historyEntry],
  };
}

export async function updateOrderPaymentInVaultAndFirestore(
  env: BackendEnv,
  orderId: string,
  nextPaymentStatus: 'paid' | 'rejected' | 'pending_verification',
  cleanReason: string,
  encryptionKeyMaterial: string,
  callerFirebaseIdToken?: string
): Promise<{
  updated: boolean;
  paymentStatus: string;
  paymentDetails: Record<string, unknown> | null;
}> {
  const nowIso = new Date().toISOString();
  const existing = await loadVaultOrder(env, orderId);
  let updatedPaymentDetails: Record<string, unknown> | null = null;

  if (existing) {
    existing.paymentStatus = nextPaymentStatus;
    try {
      const pii = await decryptAES256GCM<Record<string, unknown>>(
        existing.serverEnvelope,
        encryptionKeyMaterial
      );
      const prevDetails =
        pii.paymentDetails && typeof pii.paymentDetails === 'object'
          ? (pii.paymentDetails as Record<string, unknown>)
          : { type: 'bank_transfer' };

      updatedPaymentDetails = {
        ...prevDetails,
        status: nextPaymentStatus,
        verifiedAt: nowIso,
        verifiedBy: ADMIN_EMAIL,
        ...(nextPaymentStatus === 'paid'
          ? { paidAt: nowIso, rejectionReason: '' }
          : nextPaymentStatus === 'rejected'
          ? {
              rejectionReason:
                cleanReason || 'لم يتم التحقق من صحة إيصال التحويل، يرجى مراجعة الإدارة.',
            }
          : { rejectionReason: '' }),
      };

      pii.paymentDetails = updatedPaymentDetails;
      existing.serverEnvelope = await encryptAES256GCM(
        pii,
        encryptionKeyMaterial,
        `order:${existing.orderNumber}`
      );
    } catch {}
    await saveSealedOrderToVault(env, existing);
  }

  let firestoreUpdated = false;
  if (callerFirebaseIdToken) {
    const fsExisting = await getOrderDocRest(env, callerFirebaseIdToken, orderId);
    if (fsExisting) {
      const prevDetails =
        fsExisting.paymentDetails && typeof fsExisting.paymentDetails === 'object'
          ? (fsExisting.paymentDetails as Record<string, unknown>)
          : { type: 'bank_transfer' };

      const mergedDetails = updatedPaymentDetails || {
        ...prevDetails,
        status: nextPaymentStatus,
        verifiedAt: nowIso,
        verifiedBy: ADMIN_EMAIL,
        ...(nextPaymentStatus === 'paid'
          ? { paidAt: nowIso, rejectionReason: null }
          : nextPaymentStatus === 'rejected'
          ? {
              rejectionReason:
                cleanReason || 'لم يتم التحقق من صحة إيصال التحويل، يرجى مراجعة الإدارة.',
            }
          : { rejectionReason: null }),
      };
      updatedPaymentDetails = mergedDetails;

      firestoreUpdated = await patchOrderDocFieldsRest(env, callerFirebaseIdToken, orderId, {
        paymentStatus: nextPaymentStatus,
        paymentRejectionReason:
          nextPaymentStatus === 'rejected'
            ? String(mergedDetails.rejectionReason || '')
            : null,
        paymentDetails: mergedDetails,
        updatedAtIso: nowIso,
      });
    }
  }

  return {
    updated: Boolean(existing || firestoreUpdated),
    paymentStatus: nextPaymentStatus,
    paymentDetails: updatedPaymentDetails,
  };
}

export interface DeliveryAuthOptions {
  passcodeVerified?: boolean;
  deliveryCode?: string;
}

async function resolveAuthorizedDeliveryEntry(
  env: BackendEnv,
  encryptionKeyMaterial: string,
  orderNumber: number,
  authOptions: DeliveryAuthOptions
): Promise<
  | { status: 'ok'; entry: ServerVaultOrder; pii: Record<string, unknown>; expectedCode: string }
  | { status: 'not_found' }
  | { status: 'unauthorized' }
> {
  const passcodeVerified = Boolean(authOptions.passcodeVerified);
  const normalizedCode =
    typeof authOptions.deliveryCode === 'string'
      ? authOptions.deliveryCode.trim().toUpperCase()
      : '';

  if (!Number.isFinite(orderNumber) || orderNumber <= 0) {
    return { status: 'not_found' };
  }
  if (!passcodeVerified && normalizedCode.length < 4) {
    return { status: 'unauthorized' };
  }

  const candidateIds = new Set<string>(localDeliveryIndex.get(orderNumber) || []);

  if (env.SULTAN_KV) {
    try {
      const kvIds = (await env.SULTAN_KV.get(
        `delivery_idx:${orderNumber}`,
        'json'
      )) as string[] | null;
      if (Array.isArray(kvIds)) {
        for (const id of kvIds) {
          if (typeof id === 'string' && id) candidateIds.add(id);
        }
      }
    } catch {}
  }

  // Also scan recent local vault entries for this orderNumber in case index was rebuilt
  for (const entry of localOrdersVault.values()) {
    if (entry.orderNumber === orderNumber) {
      candidateIds.add(entry.id);
    }
  }

  const loadedOrders: ServerVaultOrder[] = [];
  for (const orderId of candidateIds) {
    const entry = await loadVaultOrder(env, orderId);
    if (entry && entry.orderNumber === orderNumber) {
      loadedOrders.push(entry);
    }
  }

  // Fallback: scan recent KV ids if indexed lookup had no hits
  if (loadedOrders.length === 0 && env.SULTAN_KV) {
    try {
      const recentIds = (await env.SULTAN_KV.get('orders:recent_ids', 'json')) as string[] | null;
      if (Array.isArray(recentIds)) {
        for (const id of recentIds.slice(0, 120)) {
          if (candidateIds.has(id)) continue;
          const loaded = await loadVaultOrder(env, id);
          if (loaded && loaded.orderNumber === orderNumber) {
            loadedOrders.push(loaded);
          }
        }
      }
    } catch {}
  }

  if (loadedOrders.length === 0) {
    return { status: 'not_found' };
  }

  for (const entry of loadedOrders) {
    try {
      const pii = await decryptAES256GCM<Record<string, unknown>>(
        entry.serverEnvelope,
        encryptionKeyMaterial
      );
      const expectedCode = String(entry.deliveryCode || pii.deliveryCode || '')
        .trim()
        .toUpperCase();

      if (passcodeVerified) {
        return { status: 'ok', entry, pii, expectedCode };
      }

      if (expectedCode && constantTimeEqualStrings(normalizedCode, expectedCode)) {
        return { status: 'ok', entry, pii, expectedCode };
      }
    } catch {}
  }

  return { status: 'unauthorized' };
}

export async function lookupOrderForDelivery(
  env: BackendEnv,
  encryptionKeyMaterial: string,
  orderNumber: number,
  authOptions: DeliveryAuthOptions
): Promise<
  | { status: 'ok'; order: Record<string, unknown> }
  | { status: 'not_found' }
  | { status: 'unauthorized' }
> {
  const matched = await resolveAuthorizedDeliveryEntry(
    env,
    encryptionKeyMaterial,
    orderNumber,
    authOptions
  );
  if (matched.status !== 'ok') {
    return { status: matched.status };
  }

  const { entry, pii, expectedCode } = matched;
  return {
    status: 'ok',
    order: {
      id: entry.id,
      orderNumber: entry.orderNumber,
      deliveryCode: expectedCode,
      orderType: entry.orderType,
      status: entry.status,
      statusHistory: entry.statusHistory,
      createdAt: entry.createdAtIso,
      formattedDate: entry.formattedDate,
      customerName: pii.customerName || '',
      phone: pii.phone || '',
      address: pii.address || '',
      floorApartment: pii.floorApartment || '',
      notes: pii.notes || '',
      location: entry.location || pii.location || null,
      items: entry.items,
      itemsCount: entry.itemsCount,
      subtotal: entry.subtotal,
      discountTotal: entry.discountTotal,
      deliveryFee: entry.deliveryFee,
      grandTotal: entry.grandTotal,
      paymentMethod: entry.paymentMethod,
      paymentStatus: entry.paymentStatus,
    },
  };
}

export async function updateDeliveryOrderStatus(
  env: BackendEnv,
  encryptionKeyMaterial: string,
  orderNumber: number,
  authOptions: DeliveryAuthOptions,
  nextStatus: 'on_the_way' | 'delivered',
  label: string
): Promise<{
  ok: boolean;
  reason?: 'not_found' | 'unauthorized';
  status?: VaultOrderStatus;
  statusHistory?: unknown[];
}> {
  const matched = await resolveAuthorizedDeliveryEntry(
    env,
    encryptionKeyMaterial,
    orderNumber,
    authOptions
  );
  if (matched.status !== 'ok') {
    return { ok: false, reason: matched.status };
  }

  const { entry } = matched;
  const historyEntry = {
    status: nextStatus,
    timestamp: new Date().toISOString(),
    label,
    updatedBy: 'driver_portal',
  };

  entry.status = nextStatus;
  entry.statusHistory = [...(entry.statusHistory || []).slice(-15), historyEntry];
  await saveSealedOrderToVault(env, entry);

  return {
    ok: true,
    status: entry.status,
    statusHistory: entry.statusHistory,
  };
}
