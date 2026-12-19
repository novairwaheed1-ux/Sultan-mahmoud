import React, { useState, useMemo, useRef } from 'react';
import {
  ChevronRight,
  Minus,
  Plus,
  ShoppingCart,
  Heart,
  Check,
  Star,
  MessageSquarePlus,
  AlertCircle,
  CheckCircle2,
  User,
} from 'lucide-react';
import type { Category, MenuItem, Offer, SizeOption, CartItem } from '../types';
import type { UserProfile } from './LoginModal';
import { type CustomerReview, submitReviewToFirestore } from '../lib/dbService';
import { motion, AnimatePresence } from 'motion/react';
import { getToppingsForItem } from '../data/menuData';
import { getEffectiveItemPricing } from '../utils/pricing';
import { containsProfanity } from '../utils/profanityFilter';

interface DishDetailScreenProps {
  key?: React.Key;
  item: MenuItem;
  categories?: Category[];
  offers?: Offer[];
  reviews?: CustomerReview[];
  currentUser?: UserProfile | null;
  onRequireLogin?: () => void;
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

const RATING_LABELS: Record<number, string> = {
  1: 'ضعيف',
  2: 'مقبول',
  3: 'جيد',
  4: 'جيد جداً',
  5: 'ممتاز جداً',
};

function formatReviewDate(iso?: string): string {
  if (!iso) return 'الآن';
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export default function DishDetailScreen({
  item,
  categories = [],
  offers = [],
  reviews = [],
  currentUser = null,
  onRequireLogin,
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

  // Per-dish review state
  const [reviewRating, setReviewRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewSuccess, setReviewSuccess] = useState('');

  const liked = onToggleFavorite ? isFavorite : localLike;
  const isUnavailable = item.available === false;

  const imageRef = useRef<HTMLImageElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);

  const dishReviews = useMemo(
    () => reviews.filter((r) => r.dishId === item.id),
    [reviews, item.id]
  );

  const dishAverageRating = useMemo(() => {
    if (dishReviews.length === 0) return item.rating.toFixed(1);
    const total = dishReviews.reduce((acc, r) => acc + (Number(r.rating) || 5), 0);
    return (total / dishReviews.length).toFixed(1);
  }, [dishReviews, item.rating]);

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

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError('');
    setReviewSuccess('');

    if (!currentUser?.isLoggedIn) {
      onRequireLogin?.();
      return;
    }

    const cleanComment = reviewComment.trim();
    if (cleanComment.length < 3) {
      setReviewError('يرجى كتابة تعليق قصير عن تجربتك مع هذه الوجبة.');
      return;
    }

    if (containsProfanity(cleanComment)) {
      setReviewError('نعتذر، التعليق يحتوي على ألفاظ غير لائقة ولا يمكن نشره.');
      return;
    }

    setIsSubmittingReview(true);
    try {
      await submitReviewToFirestore({
        userId: currentUser.uid,
        userEmail: currentUser.email || '',
        customerName:
          currentUser.name ||
          (currentUser.email ? currentUser.email.split('@')[0] : 'عميل السلطان محمود'),
        rating: reviewRating,
        comment: cleanComment,
        dishId: item.id,
        dishName: item.name,
      });

      setReviewComment('');
      setReviewRating(5);
      setReviewSuccess('تم نشر تقييمك لهذه الوجبة بنجاح!');
    } catch (err: any) {
      if (err?.message === 'AUTH_REQUIRED') {
        onRequireLogin?.();
      } else {
        setReviewError('تعذر حفظ التقييم حالياً، يرجى المحاولة مرة أخرى.');
      }
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const activeStars = hoverRating || reviewRating;

  return (
    <AnimatePresence>
      <motion.div
        key="dish-detail-fullpage"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="fixed inset-0 z-[250] flex flex-col overflow-hidden bg-[#111113] text-white pointer-events-auto"
        dir="rtl"
      >
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Top Bar */}
          <div className="w-full max-w-2xl mx-auto flex items-center justify-between px-3.5 sm:px-5 pt-3.5 pb-3 shrink-0 z-30 border-b border-white/[0.08]">
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={onClose}
              className="w-11 h-11 rounded-xl bg-[#23252C] hover:bg-[#2C2E36] border border-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
              title="رجوع للقائمة"
            >
              <ChevronRight className="w-5 h-5" />
            </motion.button>

            <span className="text-xs font-bold text-red-400">
              مطعم السلطان محمود السوري
            </span>

            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={() => {
                if (onToggleFavorite) onToggleFavorite(item.id);
                else setLocalLike((p) => !p);
              }}
              className="w-11 h-11 rounded-xl bg-[#23252C] hover:bg-[#2C2E36] border border-white/10 flex items-center justify-center transition-colors cursor-pointer"
              title="إضافة للمفضلة"
            >
              <Heart
                className={`w-4.5 h-4.5 transition-colors ${
                  liked ? 'text-[#D92B2B] fill-[#D92B2B]' : 'text-[#BDBDBD]'
                }`}
              />
            </motion.button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden no-scrollbar w-full max-w-2xl mx-auto px-3.5 sm:px-5 pb-28 pt-4 sm:pt-5 space-y-5 sm:space-y-6">
            {/* Product Spotlight Card */}
            <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-5 flex flex-col sm:flex-row items-center justify-between gap-5">
              <div className="flex-1 text-right min-w-0 space-y-2">
                {sizePricing.discountPercent > 0 && (
                  <span className="inline-block px-2.5 py-0.5 rounded-md bg-[#D92B2B] text-white text-xs font-extrabold">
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

                <div className="flex items-center gap-2 text-xs text-[#BDBDBD]">
                  <div className="inline-flex items-center gap-1 text-amber-400 font-bold tabular-nums">
                    <Star className="w-3.5 h-3.5 fill-amber-400" />
                    <span>{dishAverageRating}</span>
                  </div>
                  <span>·</span>
                  <span className="tabular-nums">
                    {dishReviews.length > 0
                      ? `${dishReviews.length} تقييم للوجبة`
                      : 'تقييم مرتفع من العملاء'}
                  </span>
                </div>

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
                className="relative shrink-0 flex items-center justify-center w-44 h-36 sm:w-52 sm:h-40 rounded-2xl bg-[radial-gradient(circle_at_center,_#252730_0%,_#17181D_75%,_#131419_100%)] border border-white/[0.06] overflow-hidden p-0"
              >
                <motion.div
                  initial={
                    initialCoords
                      ? { scale: 0.78, opacity: 0.6, rotate: -6 }
                      : { scale: 0.9, opacity: 0 }
                  }
                  animate={{
                    scale: sizeFactor.scale,
                    opacity: 1,
                    rotate: item.category === 'drinks' ? rotation : 0,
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
                      e.currentTarget.src =
                        '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp';
                    }}
                    className={`w-full h-full select-none pointer-events-none ${
                      item.image?.startsWith('data:image/png')
                        ? 'object-contain drop-shadow-[0_14px_24px_rgba(0,0,0,0.65)]'
                        : 'object-cover rounded-xl'
                    }`}
                  />
                </motion.div>
              </div>
            </div>

            {/* Sizes */}
            {item.sizes && item.sizes.length > 1 && (
              <div>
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
                            ? 'bg-[#D92B2B] text-white border-red-400 shadow-lg shadow-red-950/35 font-extrabold'
                            : 'bg-[#1B1C20] text-[#E5E5E5] border-white/[0.08] hover:bg-[#23252C]'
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
              <div>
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
                            ? 'bg-[#241315] text-white border-red-500/60'
                            : 'bg-[#1B1C20] text-[#E5E5E5] border-white/[0.08] hover:bg-[#23252C]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-4.5 h-4.5 rounded-md flex items-center justify-center transition-colors ${
                              isChecked
                                ? 'bg-[#D92B2B] text-white'
                                : 'border border-white/25 bg-[#131418]'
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
              <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-4">
                <h3 className="text-xs font-bold text-red-400 mb-1.5">عن الوجبة</h3>
                <p className="text-xs sm:text-sm text-[#BDBDBD] leading-relaxed">
                  {item.description}
                </p>
              </div>
            )}

            {/* Per-Dish User Reviews & Rating Section */}
            <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                    <MessageSquarePlus className="w-4 h-4 text-red-400" />
                    <span>تقييمات المستخدمين لهذه الوجبة</span>
                  </h3>
                  <p className="text-[11px] text-[#BDBDBD] mt-0.5">
                    شارك رأيك وتقييمك بالنجوم في «{item.name}»
                  </p>
                </div>

                <div className="flex items-center gap-2 bg-[#131418] border border-white/[0.08] px-3 py-1.5 rounded-xl">
                  <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                  <span className="text-sm font-extrabold text-white tabular-nums">
                    {dishAverageRating}
                  </span>
                  <span className="text-[11px] text-[#8C8C8C] tabular-nums">
                    ({dishReviews.length})
                  </span>
                </div>
              </div>

              {/* Add Review Form for this specific dish */}
              {currentUser?.isLoggedIn ? (
                <form onSubmit={handleReviewSubmit} className="space-y-3 bg-[#131418] border border-white/[0.06] rounded-xl p-3.5">
                  {reviewError && (
                    <div className="p-2.5 bg-red-950/50 border border-red-500/40 text-red-200 text-xs font-semibold rounded-xl flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{reviewError}</span>
                    </div>
                  )}

                  {reviewSuccess && (
                    <div className="p-2.5 bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 text-xs font-semibold rounded-xl flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{reviewSuccess}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onMouseEnter={() => setHoverRating(star)}
                          onMouseLeave={() => setHoverRating(0)}
                          onClick={() => setReviewRating(star)}
                          aria-label={`تقييم ${star} نجوم`}
                          className="p-1 transition-transform hover:scale-110 active:scale-95 cursor-pointer"
                        >
                          <Star
                            className={`w-5 h-5 transition-colors ${
                              star <= activeStars
                                ? 'text-amber-400 fill-amber-400'
                                : 'text-neutral-600'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <span className="text-xs font-bold text-amber-400">
                      {RATING_LABELS[activeStars]}
                    </span>
                  </div>

                  <textarea
                    rows={2}
                    maxLength={500}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder={`اكتب تعليقك وتجربتك مع ${item.name}...`}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-white/10 focus:border-[#D92B2B] bg-[#1B1C20] text-xs sm:text-sm text-white placeholder:text-[#737373] outline-none resize-none"
                    required
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-[#BDBDBD] flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-red-400" />
                      <span>باسم: <strong className="text-white">{currentUser.name}</strong></span>
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmittingReview}
                      className="px-4 py-2 rounded-lg bg-[#D92B2B] hover:bg-[#EF4444] text-white text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {isSubmittingReview ? 'جاري النشر...' : 'إرسال التقييم'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="bg-[#131418] border border-white/[0.06] rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <p className="text-xs text-[#BDBDBD] text-center sm:text-right">
                    سجّل دخولك بحساب Google لإضافة تقييم نجوم وتعليق على هذه الوجبة.
                  </p>
                  {onRequireLogin && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onRequireLogin();
                      }}
                      className="px-4 py-2 rounded-lg bg-[#D92B2B] hover:bg-[#EF4444] text-white text-xs font-extrabold shrink-0 cursor-pointer"
                    >
                      تسجيل الدخول للتقييم
                    </button>
                  )}
                </div>
              )}

              {/* Filtered Reviews List for this Dish */}
              {dishReviews.length === 0 ? (
                <p className="text-xs text-[#8C8C8C] text-center py-3">
                  لا توجد تقييمات لهذه الوجبة بعد — كن أول من يقيّمها!
                </p>
              ) : (
                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                  {dishReviews.map((rev, idx) => (
                    <div
                      key={rev.id || idx}
                      className="bg-[#131418] border border-white/[0.06] rounded-xl p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 rounded-full bg-[#D92B2B] text-white flex items-center justify-center font-extrabold text-[11px] shrink-0">
                            {(rev.customerName || 'ع').charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <span className="block text-xs font-bold text-white truncate">
                              {rev.customerName}
                            </span>
                            <span className="block text-[10px] text-[#8C8C8C]">
                              {formatReviewDate(rev.createdAt)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`w-3 h-3 ${
                                star <= (Number(rev.rating) || 5)
                                  ? 'text-amber-400 fill-amber-400'
                                  : 'text-neutral-700'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-xs text-[#D4D4D4] leading-relaxed">{rev.comment}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Sticky Bottom Action Bar */}
          <motion.div
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-0 inset-x-0 bg-[#16171B]/95 backdrop-blur-md border-t border-white/[0.08] p-3 sm:p-4 z-40"
          >
            <div className="max-w-2xl mx-auto flex items-center gap-2.5 sm:gap-3">
              <div className="flex items-center gap-1 bg-[#23252C] rounded-xl p-1 shrink-0 border border-white/10">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.88 }}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                  className="w-10 h-10 rounded-lg bg-[#16171B] text-white flex items-center justify-center disabled:opacity-30 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </motion.button>
                <span className="w-8 text-center font-bold text-sm text-white tabular-nums">
                  {quantity}
                </span>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.88 }}
                  onClick={() => setQuantity((q) => q + 1)}
                  className="w-10 h-10 rounded-lg bg-[#16171B] text-white flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </motion.button>
              </div>

              <motion.button
                type="button"
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.97 }}
                onClick={handleAddToCartClick}
                disabled={isAdding || isUnavailable}
                className="flex-1 h-12 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] disabled:bg-neutral-800 disabled:text-neutral-400 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-950/35 transition-colors cursor-pointer"
              >
                <ShoppingCart className="w-4.5 h-4.5" />
                <span>
                  {isUnavailable
                    ? 'هذا الصنف غير متوفر حالياً'
                    : `إضافة للسلة (${currentPrice} ج.م)`}
                </span>
              </motion.button>
            </div>
          </motion.div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
