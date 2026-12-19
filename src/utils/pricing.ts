import type { Category, MenuItem, Offer, OrderType, Topping } from '../types.ts';

export function isOfferCurrentlyValid(offer: Offer, now = new Date()): boolean {
  if (!offer || !offer.active || !offer.discountPercent || offer.discountPercent <= 1) {
    return false;
  }

  const nowMs = now.getTime();
  if (offer.startDate) {
    const startMs = new Date(offer.startDate).getTime();
    if (!Number.isNaN(startMs) && nowMs < startMs) {
      return false;
    }
  }
  if (offer.endDate) {
    // Include full end date day if YYYY-MM-DD format is used
    const endStr = offer.endDate.length === 10 ? `${offer.endDate}T23:59:59.999` : offer.endDate;
    const endMs = new Date(endStr).getTime();
    if (!Number.isNaN(endMs) && nowMs > endMs) {
      return false;
    }
  }

  return true;
}

export interface ItemPricingResult {
  originalPrice: number;
  finalPrice: number;
  discountPercent: number;
  offerTitle: string | null;
}

/**
 * Single highest applicable valid discount rule (prevents stacking discounts).
 */
export function getEffectiveItemPricing(
  item: MenuItem,
  basePrice: number,
  categories: Category[],
  offers: Offer[],
  now = new Date()
): ItemPricingResult {
  const safeBase = Math.max(0, Math.round(Number(basePrice) || 0));
  let bestPercent = 0;
  let bestTitle: string | null = null;

  const sanitizePercent = (val: unknown): number => {
    const n = Number(val) || 0;
    if (n <= 1) return 0; // Disallow meaningless 1% discounts
    return Math.min(90, Math.round(n));
  };

  // 1. Check active campaign offers matching item, category, or all
  for (const offer of offers) {
    if (!isOfferCurrentlyValid(offer, now)) continue;
    const appliesToAll = offer.targetType === 'all';
    const appliesToCategory =
      offer.targetType === 'category' && offer.categoryId === item.category;
    const appliesToItem =
      offer.targetType === 'items' &&
      Array.isArray(offer.itemIds) &&
      offer.itemIds.includes(item.id);

    const offerPct = sanitizePercent(offer.discountPercent);
    if ((appliesToAll || appliesToCategory || appliesToItem) && offerPct > bestPercent) {
      bestPercent = offerPct;
      bestTitle = offer.title;
    }
  }

  // 2. Check category-level discount if higher
  const cat = categories.find((c) => c.id === item.category);
  const catDiscount = sanitizePercent(cat?.discountPercent);
  if (catDiscount > bestPercent) {
    bestPercent = catDiscount;
    bestTitle = cat ? `خصم ${cat.name}` : null;
  }

  // 3. Check item-level discount if higher
  const itemDiscount = sanitizePercent(item.discountPercent);
  if (itemDiscount > bestPercent) {
    bestPercent = itemDiscount;
    bestTitle = `خصم خاص`;
  }

  if (bestPercent <= 1) {
    return {
      originalPrice: safeBase,
      finalPrice: safeBase,
      discountPercent: 0,
      offerTitle: null,
    };
  }

  const finalPrice = Math.max(1, Math.round(safeBase * (1 - bestPercent / 100)));
  return {
    originalPrice: safeBase,
    finalPrice,
    discountPercent: bestPercent,
    offerTitle: bestTitle,
  };
}

export function resolveBasePriceForSelection(
  menuItem: MenuItem,
  sizeId?: string
): { basePrice: number; sizeName: string } {
  const sizes = Array.isArray(menuItem.sizes) ? menuItem.sizes : [];
  const matched = sizeId ? sizes.find((s) => s.id === sizeId) : sizes[0];
  if (matched) {
    return { basePrice: Number(matched.price) || menuItem.defaultPrice, sizeName: matched.name };
  }
  return {
    basePrice: Number(menuItem.defaultPrice) || 0,
    sizeName: sizes[0]?.name || 'قياسي',
  };
}

export function computeToppingsTotal(
  toppingNamesOrIds: string[] | undefined,
  allToppings: Topping[]
): number {
  if (!Array.isArray(toppingNamesOrIds) || toppingNamesOrIds.length === 0) return 0;
  let sum = 0;
  for (const key of toppingNamesOrIds) {
    const found = allToppings.find((t) => t.id === key || t.name === key);
    if (found) sum += Number(found.price) || 0;
  }
  return sum;
}

export interface CartTotalsSummary {
  rawSubtotal: number;
  discountTotal: number;
  subtotalAfterDiscount: number;
  deliveryFee: number;
  grandTotal: number;
}

export function calculateAuthoritativeOrderTotals(
  cartLines: Array<{
    menuItemId?: string;
    sizeId?: string;
    quantity: number;
    toppings?: string[];
    toppingIds?: string[];
    price?: number;
  }>,
  menuItems: MenuItem[],
  toppings: Topping[],
  categories: Category[],
  offers: Offer[],
  orderType: OrderType = 'delivery',
  deliveryFeeAmount = 15
): CartTotalsSummary {
  let rawSubtotal = 0;
  let subtotalAfterDiscount = 0;

  for (const line of cartLines) {
    const qty = Math.max(1, Math.min(99, Math.round(Number(line.quantity) || 1)));
    const item = line.menuItemId
      ? menuItems.find((m) => m.id === line.menuItemId)
      : undefined;

    if (!item) {
      const unit = Math.max(0, Number(line.price) || 0);
      rawSubtotal += unit * qty;
      subtotalAfterDiscount += unit * qty;
      continue;
    }

    const { basePrice } = resolveBasePriceForSelection(item, line.sizeId);
    const pricing = getEffectiveItemPricing(item, basePrice, categories, offers);
    const toppingCost =
      item.category === 'drinks' || item.category === 'appetizers'
        ? 0
        : computeToppingsTotal(line.toppingIds || line.toppings, toppings);

    rawSubtotal += (pricing.originalPrice + toppingCost) * qty;
    subtotalAfterDiscount += (pricing.finalPrice + toppingCost) * qty;
  }

  const discountTotal = Math.max(0, rawSubtotal - subtotalAfterDiscount);
  const deliveryFee =
    orderType === 'pickup' ? 0 : subtotalAfterDiscount > 0 ? deliveryFeeAmount : 0;
  const grandTotal = subtotalAfterDiscount + deliveryFee;

  return {
    rawSubtotal,
    discountTotal,
    subtotalAfterDiscount,
    deliveryFee,
    grandTotal,
  };
}
