import React from 'react';
import { X, Minus, Plus, ArrowUpLeft, ShoppingCart, Truck, Store } from 'lucide-react';
import type { CartItem, OrderType } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { DEFAULT_DELIVERY_FEE } from '../data/storeDefaults';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  setItems: React.Dispatch<React.SetStateAction<CartItem[]>>;
  orderType: OrderType;
  onOrderTypeChange: (type: OrderType) => void;
  onCheckout: () => void;
  onViewItem?: (menuItemId: string) => void;
  isLoggedIn?: boolean;
}

export default function CartDrawer({
  isOpen,
  onClose,
  items,
  setItems,
  orderType,
  onOrderTypeChange,
  onCheckout,
  onViewItem,
  isLoggedIn = true,
}: CartDrawerProps) {
  const updateQuantity = (id: string, delta: number) => {
    setItems((prev) =>
      prev
        .map((item) => {
          if (item.id === id) {
            const newQuantity = Math.max(0, item.quantity + delta);
            return { ...item, quantity: newQuantity };
          }
          return item;
        })
        .filter((item) => item.quantity > 0)
    );
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const rawSubtotal = items.reduce(
    (acc, item) => acc + (item.originalPrice || item.price) * item.quantity,
    0
  );
  const subtotal = items.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const discountTotal = Math.max(0, rawSubtotal - subtotal);
  const delivery = orderType === 'pickup' ? 0 : subtotal > 0 ? DEFAULT_DELIVERY_FEE : 0;
  const total = subtotal + delivery;

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-black/70 backdrop-blur-xs z-[200]"
            onClick={onClose}
          />

          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 280, mass: 0.85 }}
            className="fixed inset-y-0 left-0 w-full max-w-[460px] bg-[#16171B] text-white z-[201] flex flex-col overflow-hidden shadow-2xl border-r border-white/10"
            dir="rtl"
          >
            {/* Header */}
            <div className="px-6 pt-5 pb-4 bg-[#1B1C20] border-b border-white/[0.08]">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2
                    className="text-2xl font-bold text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    سلة طلباتك
                  </h2>
                  <p className="text-xs text-[#BDBDBD] mt-1">
                    مراجعة الأصناف قبل تأكيد الأوردر
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="إغلاق السلة"
                  className="w-10 h-10 shrink-0 rounded-xl border border-white/15 bg-[#23252C] hover:bg-[#D92B2B] hover:border-[#D92B2B] text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Line Items */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
              {items.length > 0 ? (
                items.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl bg-[#23252C] border border-white/[0.08] flex items-center gap-3.5"
                  >
                    <div className="w-20 h-16 rounded-xl bg-[radial-gradient(circle_at_center,_#252730_0%,_#17181D_75%,_#131419_100%)] border border-white/[0.06] shrink-0 overflow-hidden flex items-center justify-center">
                      <img
                        referrerPolicy="no-referrer"
                        src={item.image}
                        alt={item.name}
                        decoding="async"
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.src =
                            '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp';
                        }}
                        className="w-full h-full object-cover select-none pointer-events-none"
                      />
                    </div>

                    <div className="flex-1 min-w-0 text-right">
                      <h3 className="text-sm font-bold text-white leading-snug line-clamp-1">
                        {item.name}
                      </h3>

                      <p className="text-xs text-[#BDBDBD] mt-0.5 tabular-nums">
                        {item.sizeName} · {(item.price * item.quantity).toFixed(0)} ج.م
                      </p>

                      {item.toppings && item.toppings.length > 0 && (
                        <p className="text-[11px] text-red-300 mt-0.5 line-clamp-1">
                          + {item.toppings.join(' · ')}
                        </p>
                      )}

                      <div className="mt-2.5 flex items-center gap-3 flex-wrap">
                        <div className="inline-flex items-center rounded-lg bg-[#16171B] border border-white/10 text-white">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, -1)}
                            aria-label="إنقاص الكمية"
                            className="w-7 h-7 flex items-center justify-center hover:bg-white/10 transition-colors cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-7 text-center text-xs font-bold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, 1)}
                            aria-label="زيادة الكمية"
                            className="w-7 h-7 flex items-center justify-center hover:bg-white/10 transition-colors cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>

                        {onViewItem && (
                          <button
                            type="button"
                            onClick={() => onViewItem(item.menuItemId)}
                            className="inline-flex items-center gap-1 text-xs text-[#BDBDBD] hover:text-white underline underline-offset-4 cursor-pointer"
                          >
                            <span>التفاصيل</span>
                            <ArrowUpLeft className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      aria-label={`حذف ${item.name}`}
                      className="p-2 text-[#8C8C8C] hover:text-red-400 transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))
              ) : (
                <div className="py-20 text-center flex flex-col items-center gap-3">
                  <div className="w-14 h-14 rounded-2xl bg-[#23252C] border border-white/10 flex items-center justify-center">
                    <ShoppingCart className="w-7 h-7 text-[#8C8C8C]" />
                  </div>
                  <p className="text-sm font-bold text-white">سلة طلباتك فارغة حالياً</p>
                  <p className="text-xs text-[#BDBDBD]">
                    أضف وجباتك المفضلة من قائمة مطعم السلطان محمود للبدء.
                  </p>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 pt-4 pb-6 bg-[#1B1C20] border-t border-white/[0.08] mt-auto space-y-4">
              {items.length > 0 && (
                <>
                  {/* Delivery vs Pickup Switch */}
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#111113] border border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => onOrderTypeChange('delivery')}
                      className={`h-9 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        orderType === 'delivery'
                          ? 'bg-[#D92B2B] text-white'
                          : 'text-[#BDBDBD] hover:text-white'
                      }`}
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>توصيل للمنزل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOrderTypeChange('pickup')}
                      className={`h-9 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        orderType === 'pickup'
                          ? 'bg-[#D92B2B] text-white'
                          : 'text-[#BDBDBD] hover:text-white'
                      }`}
                    >
                      <Store className="w-3.5 h-3.5" />
                      <span>استلام من المطعم</span>
                    </button>
                  </div>

                  <div className="space-y-1.5 text-xs text-[#BDBDBD] tabular-nums">
                    <div className="flex items-center justify-between">
                      <span>المجموع الفرعي</span>
                      <span className="text-white font-semibold">{subtotal.toFixed(0)} ج.م</span>
                    </div>
                    {discountTotal > 0 && (
                      <div className="flex items-center justify-between text-emerald-400">
                        <span>قيمة الخصم المطبقة</span>
                        <span className="font-bold">-{discountTotal.toFixed(0)} ج.م</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span>{orderType === 'pickup' ? 'رسوم الاستلام من الفرع' : 'خدمة التوصيل'}</span>
                      <span className="text-white font-semibold">
                        {delivery === 0 ? 'مجاناً (0 ج.م)' : `${delivery.toFixed(0)} ج.م`}
                      </span>
                    </div>
                  </div>
                </>
              )}

              <div className="flex items-center justify-between text-sm text-white pt-2 border-t border-white/[0.08] tabular-nums">
                <span className="text-[#BDBDBD] font-medium">الإجمالي المطلوب</span>
                <span className="font-bold text-lg text-red-400">{total.toFixed(0)} ج.م</span>
              </div>

              {items.length > 0 && !isLoggedIn && (
                <p className="text-[11px] font-semibold text-red-300 bg-[#241315] border border-red-500/30 rounded-xl px-3 py-2 text-center">
                  يتطلب إتمام الطلب تسجيل الدخول بحساب Google أولاً
                </p>
              )}

              <button
                type="button"
                onClick={onCheckout}
                disabled={items.length === 0}
                className="w-full h-12 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] disabled:bg-neutral-800 disabled:text-neutral-500 text-white font-extrabold text-sm transition-colors cursor-pointer shadow-lg shadow-red-950/35"
              >
                {items.length > 0 && !isLoggedIn
                  ? `سجل الدخول لإتمام الطلب (${total.toFixed(0)} ج.م)`
                  : `إتمام الطلب والدفع (${total.toFixed(0)} ج.م)`}
              </button>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
