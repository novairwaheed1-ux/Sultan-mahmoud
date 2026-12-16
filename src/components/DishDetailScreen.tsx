import React, { useState, useMemo, useRef } from 'react';
import { ChevronRight, Minus, Plus, ShoppingBag, Heart, Check } from 'lucide-react';
import type { Category, MenuItem, Offer, SizeOption, CartItem } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { getToppingsForItem } from '../data/menuData';
import { getEffectiveItemPricing } from '../utils/pricing';

interface DishDetailScreenProps {
  key?: React.Key;
  item: MenuItem;
  categories?: Category[];
  offers?: Offer[];
  isFavorite?: boolean;
  onToggleFavorite?: (itemId: string) => void;
  onClose: () => void;
  onAdd: (
    item: CartItem,
    startX: number,
    startY: number,
    startSize?: number,
    customImg?: string,
    skipFly?: boolean
  ) => void;
  initialCoords?: { x: number; y: number; size: number } | null;
}

export default function DishDetailScreen({
  item,
  categories = [],
  offers = [],
  isFavorite = false,
  onToggleFavorite,
  onClose,
  onAdd,
  initialCoords,
}: DishDetailScreenProps) {
  const [selectedSize, setSelectedSize] = useState<SizeOption>(
    item.sizes[0] || { id: 'medium', name: 'قياسي', price: item.defaultPrice }
  );
  const [selectedToppings, setSelectedToppings] = useState<string[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [localLike, setLocalLike] = useState(isFavorite);
  const [isAdding, setIsAdding] = useState(false);

  const liked = onToggleFavorite ? isFavorite : localLike;
  const isUnavailable = item.available === false;

  const imageRef = useRef<HTMLImageElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);

  const sizeFactor = useMemo(() => {
    const sId = (selectedSize.id || '').toLowerCase();
    const sName = (selectedSize.name || '').toLowerCase();
    const sizes = item.sizes || [];
    const index = sizes.findIndex((s) => s.id === selectedSize.id);
    const totalSizes = sizes.length;

    if (totalSizes <= 1) {
      return { scale: 1.0, label: selectedSize.name || 'حجم قياسي' };
    }
    if (totalSizes === 2) {
      return index === 0
        ? { scale: 0.88, label: selectedSize.name || 'صغير' }
        : { scale: 1.15, label: selectedSize.name || 'كبير' };
    }
    const isSmall = sId === 's' || sId === 'small' || sName.includes('صغير') || index === 0;
    const isLarge =
      sId === 'l' ||
      sId === 'large' ||
      sId === 'xl' ||
      sId === 'family' ||
      sName.includes('كبير') ||
      sName.includes('عائلي') ||
      index >= 2;

    if (isSmall) return { scale: 0.84, label: selectedSize.name || 'صغير' };
    if (isLarge) return { scale: 1.16, label: selectedSize.name || 'كبير' };
    return { scale: 1.0, label: selectedSize.name || 'وسط' };
  }, [selectedSize, item.sizes]);

  const availableToppings = useMemo(() => getToppingsForItem(item), [item]);
  const hasToppings = item.category !== 'drinks' && availableToppings.length > 0;

  const handleSizeChange = (size: SizeOption) => {
    setSelectedSize(size);
    setRotation((prev) => prev + 35);
  };

  const toggleTopping = (toppingId: string) => {
    setSelectedToppings((prev) =>
      prev.includes(toppingId) ? prev.filter((id) => id !== toppingId) : [...prev, toppingId]
    );
  };

  const sizePricing = getEffectiveItemPricing(item, selectedSize.price, categories, offers);
  const toppingsPrice = selectedToppings.reduce(
    (sum, id) => sum + (availableToppings.find((t) => t.id === id)?.price || 0),
    0
  );
  const unitPrice = sizePricing.finalPrice + toppingsPrice;
  const currentPrice = unitPrice * quantity;

  const handleAddToCartClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isAdding || isUnavailable) return;
    setIsAdding(true);

    let startX = typeof window !== 'undefined' ? window.innerWidth / 2 : 200;
    let startY = 160;
    let dishSize = 160;

    if (dockRef.current) {
      const rect = dockRef.current.getBoundingClientRect();
      startX = rect.left + rect.width / 2;
      startY = rect.top + rect.height / 2;
      dishSize = rect.width || 160;
    }

    const cartItem: CartItem = {
      id: `${item.id}-${selectedSize.id}-${Date.now()}`,
      menuItemId: item.id,
      name: item.name,
      price: unitPrice,
      originalPrice: sizePricing.originalPrice + toppingsPrice,
      discountPercent: sizePricing.discountPercent,
      quantity,
      sizeId: selectedSize.id,
      sizeName: selectedSize.name,
      image: item.image,
      description: item.description,
      category: item.category,
      toppingIds: hasToppings && selectedToppings.length > 0 ? [...selectedToppings] : undefined,
      toppings:
        hasToppings && selectedToppings.length > 0
          ? selectedToppings.map((id) => availableToppings.find((t) => t.id === id)?.name || id)
          : undefined,
    };

    onAdd(cartItem, startX, startY, dishSize, item.image, false);
    onClose();
  };

  return (
    <AnimatePresence>
      <motion.div
        key="dish-detail-fullpage"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="fixed inset-0 z-[250] flex flex-col overflow-hidden bg-[#101010] text-white pointer-events-auto"
        dir="rtl"
      >
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Top Bar */}
          <div className="w-full max-w-2xl mx-auto flex items-center justify-between px-5 pt-4 pb-3 shrink-0 z-30 border-b border-white/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-[#202020] hover:bg-[#2A2A2A] border border-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
              title="رجوع للقائمة"
            >
              <ChevronRight className="w-5 h-5" />
            </button>

            <span className="text-xs font-bold text-[#BDBDBD]">
              مطعم السلطان محمود السوري
            </span>

            <button
              type="button"
              onClick={() => {
                if (onToggleFavorite) onToggleFavorite(item.id);
                else setLocalLike((p) => !p);
              }}
              className="w-9 h-9 rounded-xl bg-[#202020] hover:bg-[#2A2A2A] border border-white/10 flex items-center justify-center transition-colors cursor-pointer"
              title="إضافة للمفضلة"
            >
              <Heart
                className={`w-4.5 h-4.5 transition-colors ${
                  liked ? 'text-red-500 fill-red-500' : 'text-[#BDBDBD]'
                }`}
              />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden no-scrollbar w-full max-w-2xl mx-auto px-5 pb-28 pt-5">
            {/* Product Spotlight Card */}
            <div className="bg-[#181818] border border-white/[0.08] rounded-2xl p-5 flex flex-col sm:flex-row items-center justify-between gap-5 mb-6">
              <div className="flex-1 text-right min-w-0 space-y-2">
                {sizePricing.discountPercent > 0 && (
                  <span className="inline-block px-2.5 py-0.5 rounded-md bg-[#DC2626] text-white text-xs font-bold">
                    خصم {sizePricing.discountPercent}%
                  </span>
                )}
                {isUnavailable && (
                  <span className="inline-block px-2.5 py-0.5 rounded-md bg-neutral-800 border border-white/15 text-[#BDBDBD] text-xs font-bold">
                    غير متوفر حالياً
                  </span>
                )}
                <h1
                  className="text-2xl sm:text-3xl font-bold text-white leading-tight"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {item.name}
                </h1>

                <div className="flex items-baseline gap-2.5 pt-1 tabular-nums">
                  <span className="text-3xl font-bold text-red-400">{unitPrice}</span>
                  <span className="text-sm font-bold text-red-400">ج.م</span>
                  {sizePricing.discountPercent > 0 && (
                    <span className="text-sm text-[#8C8C8C] line-through">
                      {sizePricing.originalPrice + toppingsPrice} ج.م
                    </span>
                  )}
                </div>
              </div>

              <div
                ref={dockRef}
                className="relative shrink-0 flex items-center justify-center w-40 h-40 sm:w-48 sm:h-48 rounded-2xl bg-[#121212] border border-white/[0.06] p-3"
              >
                <motion.div
                  initial={
                    initialCoords
                      ? { scale: 0.78, opacity: 0.6, rotate: -15 }
                      : { scale: 0.9, opacity: 0 }
                  }
                  animate={{
                    scale: sizeFactor.scale,
                    opacity: 1,
                    rotate: rotation,
                  }}
                  transition={{
                    scale: { type: 'spring', damping: 20, stiffness: 260 },
                    rotate: { duration: 0.35, ease: [0.16, 1, 0.3, 1] },
                    opacity: { duration: 0.2 },
                  }}
                  className="w-full h-full flex items-center justify-center"
                >
                  <img
                    ref={imageRef}
                    src={item.image}
                    alt={item.name}
                    loading="eager"
                    decoding="async"
                    onError={(e) => {
                      e.currentTarget.src = '/dishes/grill_chicken.webp';
                    }}
                    className="w-full h-full object-contain select-none pointer-events-none drop-shadow-[0_14px_24px_rgba(0,0,0,0.65)]"
                  />
                </motion.div>
              </div>
            </div>

            {/* Sizes */}
            {item.sizes && item.sizes.length > 1 && (
              <div className="mb-6">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-sm font-bold text-white">اختيار الحجم</span>
                  <span className="text-xs font-semibold text-[#BDBDBD]">
                    المختار: {selectedSize.name}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {item.sizes.map((sz) => {
                    const isSelected = selectedSize.id === sz.id;
                    const szPricing = getEffectiveItemPricing(item, sz.price, categories, offers);
                    return (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() => handleSizeChange(sz)}
                        className={`p-3 rounded-xl border transition-all cursor-pointer flex flex-col items-center justify-center text-center select-none ${
                          isSelected
                            ? 'bg-[#991B1B] text-white border-red-400/60 shadow-lg shadow-red-950/40'
                            : 'bg-[#181818] text-[#E5E5E5] border-white/[0.08] hover:bg-[#222222]'
                        }`}
                      >
                        <span className="text-xs sm:text-sm font-bold">{sz.name}</span>
                        <span className="text-xs font-semibold mt-1 tabular-nums opacity-90">
                          {szPricing.finalPrice} ج.م
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Extra Toppings */}
            {hasToppings && (
              <div className="mb-6">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-sm font-bold text-white">الإضافات والصوصات المميزة</span>
                  <span className="text-xs text-[#8C8C8C]">اختياري</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {availableToppings.map((top) => {
                    const isChecked = selectedToppings.includes(top.id);
                    return (
                      <button
                        key={top.id}
                        type="button"
                        onClick={() => toggleTopping(top.id)}
                        className={`w-full flex items-center justify-between p-3 rounded-xl border transition-all cursor-pointer text-right ${
                          isChecked
                            ? 'bg-[#261214] text-white border-red-500/60'
                            : 'bg-[#181818] text-[#E5E5E5] border-white/[0.08] hover:bg-[#202020]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-4.5 h-4.5 rounded-md flex items-center justify-center transition-colors ${
                              isChecked
                                ? 'bg-[#DC2626] text-white'
                                : 'border border-white/25 bg-[#121212]'
                            }`}
                          >
                            {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>
                          <span className="text-xs sm:text-sm font-semibold">{top.name}</span>
                        </div>

                        <span className="text-xs font-bold text-red-400 tabular-nums">
                          +{top.price} ج.م
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Description */}
            {item.description && (
              <div className="bg-[#181818] border border-white/[0.08] rounded-2xl p-4">
                <h3 className="text-xs font-bold text-red-400 mb-1.5">عن الوجبة</h3>
                <p className="text-xs sm:text-sm text-[#BDBDBD] leading-relaxed">
                  {item.description}
                </p>
              </div>
            )}
          </div>

          {/* Sticky Bottom Action Bar */}
          <div className="fixed bottom-0 inset-x-0 bg-[#141414]/95 backdrop-blur-md border-t border-white/[0.08] p-3.5 sm:p-4 z-40">
            <div className="max-w-2xl mx-auto flex items-center gap-3">
              <div className="flex items-center gap-1.5 bg-[#202020] rounded-xl p-1 shrink-0 border border-white/10">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                  className="w-8 h-8 rounded-lg bg-[#141414] text-white flex items-center justify-center disabled:opacity-30 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-7 text-center font-bold text-sm text-white tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  className="w-8 h-8 rounded-lg bg-[#141414] text-white flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleAddToCartClick}
                disabled={isAdding || isUnavailable}
                className="flex-1 h-11 rounded-xl bg-[#991B1B] hover:bg-[#B91C1C] disabled:bg-neutral-800 disabled:text-neutral-400 text-white active:scale-[0.98] font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-950/50 transition-all cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>
                  {isUnavailable
                    ? 'هذا الصنف غير متوفر حالياً'
                    : `إضافة للسلة (${currentPrice} ج.م)`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
