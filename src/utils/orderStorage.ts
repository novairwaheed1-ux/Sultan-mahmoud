import type { OrderRecord } from '../types';
import { fetchUserOrdersFromDatabase, syncOrderToFirestore } from '../lib/dbService';

let inMemoryOrders: OrderRecord[] = [];

function emitOrdersUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sultan-orders-updated'));
  }
}

export function getStoredOrders(): OrderRecord[] {
  return [...inMemoryOrders];
}

export function setStoredOrders(orders: OrderRecord[]): void {
  inMemoryOrders = Array.isArray(orders) ? [...orders] : [];
  emitOrdersUpdated();
}

export async function syncUserOrdersFromCloud(
  uid: string,
  email?: string | null
): Promise<OrderRecord[]> {
  if (!uid) {
    setStoredOrders([]);
    return [];
  }
  const cloudOrders = await fetchUserOrdersFromDatabase(uid, email);
  // Preserve any newly created local session order not yet indexed if missing from cloud response
  const mergedMap = new Map<string, OrderRecord>();
  for (const ord of cloudOrders) {
    mergedMap.set(ord.id, ord);
  }
  for (const ord of inMemoryOrders) {
    if (!mergedMap.has(ord.id)) {
      mergedMap.set(ord.id, ord);
    }
  }
  const sorted = Array.from(mergedMap.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  setStoredOrders(sorted);
  return sorted;
}

export async function saveOrderToHistory(order: OrderRecord): Promise<void> {
  if (typeof window === 'undefined') return;
  const existing = inMemoryOrders.filter((o) => o.id !== order.id);
  inMemoryOrders = [order, ...existing];
  emitOrdersUpdated();

  // Encrypt & seal on backend + Firestore cloud database and wait for confirmation
  await syncOrderToFirestore(order);
  inMemoryOrders = inMemoryOrders.map((o) =>
    o.id === order.id
      ? { ...o, deliveryCode: order.deliveryCode, location: order.location }
      : o
  );
  emitOrdersUpdated();
}

export function updateStoredOrderStatus(orderId: string, status: OrderRecord['status']): void {
  if (!orderId) return;
  let changed = false;
  inMemoryOrders = inMemoryOrders.map((o) => {
    if (o.id === orderId && o.status !== status) {
      changed = true;
      return { ...o, status };
    }
    return o;
  });
  if (changed) {
    emitOrdersUpdated();
  }
}

export function updateStoredOrderPaymentStatus(
  orderId: string,
  paymentStatus: NonNullable<OrderRecord['paymentStatus']>,
  rejectionReason?: string
): void {
  if (!orderId) return;
  let changed = false;
  inMemoryOrders = inMemoryOrders.map((o) => {
    if (o.id === orderId) {
      const prevReason = o.paymentRejectionReason || o.paymentDetails?.rejectionReason;
      if (o.paymentStatus !== paymentStatus || prevReason !== rejectionReason) {
        changed = true;
        return {
          ...o,
          paymentStatus,
          paymentRejectionReason:
            paymentStatus === 'rejected' ? rejectionReason || prevReason : undefined,
          paymentDetails: o.paymentDetails
            ? {
                ...o.paymentDetails,
                status:
                  paymentStatus === 'pending' ? 'pending_verification' : paymentStatus,
                rejectionReason:
                  paymentStatus === 'rejected' ? rejectionReason || prevReason : undefined,
              }
            : o.paymentDetails,
        };
      }
    }
    return o;
  });
  if (changed) {
    emitOrdersUpdated();
  }
}

export function clearOrderHistory(): void {
  inMemoryOrders = [];
  emitOrdersUpdated();
}

export function getUserOrderStats(orders: OrderRecord[]) {
  const totalOrders = orders.length;
  const totalSpent = orders.reduce((sum, o) => sum + (o.grandTotal || 0), 0);
  const lastOrder = orders.length > 0 ? orders[0] : null;

  return {
    totalOrders,
    totalSpent,
    lastOrderDate: lastOrder ? lastOrder.formattedDate : null,
    lastOrderNumber: lastOrder ? lastOrder.orderNumber : null,
  };
}
