import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Star, MessageSquarePlus, CheckCircle2, AlertCircle, User, Utensils } from 'lucide-react';
import type { MenuItem } from '../types';
import type { UserProfile } from './LoginModal';
import {
  type CustomerReview,
  getRecentReviews,
  subscribeToReviews,
  submitReviewToFirestore,
} from '../lib/dbService';
import { containsProfanity } from '../utils/profanityFilter';

interface CustomerReviewsSectionProps {
  menuItems: MenuItem[];
  sharedReviews?: CustomerReview[];
  currentUser: UserProfile | null;
  onRequireLogin: () => void;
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

export default function CustomerReviewsSection({
  menuItems,
  sharedReviews,
  currentUser,
  onRequireLogin,
}: CustomerReviewsSectionProps) {
  const [localReviews, setLocalReviews] = useState<CustomerReview[]>([]);
  const [selectedDishId, setSelectedDishId] = useState<string>('general');
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [comment, setComment] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');

  useEffect(() => {
    if (sharedReviews !== undefined) return;
    let mounted = true;
    getRecentReviews().then((data) => {
      if (mounted && data.length > 0) {
        setLocalReviews(data);
      }
    });

    const unsubscribe = subscribeToReviews((liveReviews) => {
      if (mounted) {
        setLocalReviews(liveReviews);
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [sharedReviews]);

  const reviews = sharedReviews ?? localReviews;

  const averageRating = useMemo(() => {
    if (reviews.length === 0) return '5.0';
    const sum = reviews.reduce((acc, r) => acc + (Number(r.rating) || 5), 0);
    return (sum / reviews.length).toFixed(1);
  }, [reviews]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!currentUser?.isLoggedIn) {
      onRequireLogin();
      return;
    }

    const cleanComment = comment.trim();
    if (cleanComment.length < 3) {
      setErrorMsg('يرجى كتابة تعليق قصير عن تجربتك مع الوجبة.');
      return;
    }

    if (containsProfanity(cleanComment)) {
      setErrorMsg('نعتذر، التعليق يحتوي على ألفاظ غير لائقة ولا يمكن نشره.');
      return;
    }

    const chosenDish = menuItems.find((item) => item.id === selectedDishId);
    const dishName = chosenDish
      ? chosenDish.name
      : 'تجربة عامة في مطعم السلطان محمود';

    setIsSubmitting(true);
    try {
      await submitReviewToFirestore({
        userId: currentUser.uid,
        userEmail: currentUser.email || '',
        customerName:
          currentUser.name ||
          (currentUser.email ? currentUser.email.split('@')[0] : 'عميل السلطان محمود'),
        rating,
        comment: cleanComment,
        dishId: selectedDishId,
        dishName,
      });

      setComment('');
      setRating(5);
      setSelectedDishId('general');
      setSuccessMsg('تم نشر تقييمك بنجاح! شكراً لمشاركتنا رأيك.');
    } catch (err: any) {
      if (err?.message === 'AUTH_REQUIRED') {
        onRequireLogin();
      } else {
        setErrorMsg('تعذر حفظ التقييم حالياً، يرجى المحاولة مرة أخرى.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeStars = hoverRating || rating;

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      id="customer-reviews"
      className="w-full bg-[#16171B] border-t border-white/[0.06] py-9 sm:py-12"
      dir="rtl"
    >
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-10">
        {/* Header & Overall Rating Summary */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 sm:mb-7">
          <div>
            <span className="text-xs font-semibold text-red-400">
              آراء عملاء مطعم السلطان محمود
            </span>
            <h2
              className="text-lg sm:text-2xl font-bold text-white tracking-tight mt-0.5"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              تقييمات العملاء للوجبات
            </h2>
            <p className="text-xs sm:text-sm text-[#BDBDBD] mt-1">
              شاركنا تجربتك وقيم وجبتك بالنجوم لمساعدة باقي العملاء في الاختيار.
            </p>
          </div>

          <motion.div
            whileHover={{ scale: 1.02 }}
            className="flex items-center gap-3 bg-[#23252C] border border-white/[0.08] rounded-2xl px-4 py-3 shrink-0 self-start md:self-auto"
          >
            <div className="text-2xl sm:text-3xl font-bold text-white tabular-nums">
              {averageRating}
            </div>
            <div>
              <div className="flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={`w-4 h-4 ${
                      star <= Math.round(Number(averageRating))
                        ? 'text-amber-400 fill-amber-400'
                        : 'text-neutral-600'
                    }`}
                  />
                ))}
              </div>
              <div className="text-[11px] text-[#BDBDBD] font-medium mt-0.5 tabular-nums">
                بناءً على {reviews.length} تقييم مسجل
              </div>
            </div>
          </motion.div>
        </div>

        {/* Layout: Form + Reviews Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* Add Review Card */}
          <div className="lg:col-span-4 bg-[#23252C] border border-white/[0.08] rounded-2xl p-4 sm:p-5">
            <div className="flex items-center gap-2 mb-4 pb-3 border-b border-white/[0.08]">
              <MessageSquarePlus className="w-5 h-5 text-red-400" />
              <h3 className="text-sm sm:text-base font-bold text-white">أضف تقييمك الآن</h3>
            </div>

            {currentUser?.isLoggedIn ? (
              <form onSubmit={handleSubmit} className="space-y-4">
                <AnimatePresence>
                  {errorMsg && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="p-2.5 bg-red-950/60 border border-red-500/40 text-red-200 text-xs font-semibold rounded-xl flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </motion.div>
                  )}

                  {successMsg && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="p-2.5 bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs font-semibold rounded-xl flex items-start gap-2"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{successMsg}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div>
                  <label className="text-xs font-semibold text-[#E5E5E5] mb-1.5 block">
                    اختر الوجبة أو الصنف:
                  </label>
                  <select
                    value={selectedDishId}
                    onChange={(e) => setSelectedDishId(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-white/10 focus:border-[#D92B2B] bg-[#16171B] text-xs sm:text-sm font-medium text-white outline-none cursor-pointer"
                  >
                    <option value="general">تقييم عام للمطعم</option>
                    {menuItems.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.defaultPrice} ج.م)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-[#E5E5E5]">تقييمك بالنجوم:</label>
                    <span className="text-xs font-bold text-amber-400">
                      {RATING_LABELS[activeStars]}
                    </span>
                  </div>
                  <div className="flex items-center justify-between sm:justify-start gap-1 bg-[#16171B] border border-white/10 rounded-xl px-3 py-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <motion.button
                        key={star}
                        type="button"
                        whileHover={{ scale: 1.15 }}
                        whileTap={{ scale: 0.85 }}
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(0)}
                        onClick={() => setRating(star)}
                        aria-label={`تقييم ${star} نجوم`}
                        className="w-10 h-10 flex items-center justify-center cursor-pointer"
                      >
                        <Star
                          className={`w-6 h-6 transition-colors ${
                            star <= activeStars
                              ? 'text-amber-400 fill-amber-400'
                              : 'text-neutral-600'
                          }`}
                        />
                      </motion.button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-[#E5E5E5] mb-1.5 block">
                    رأيك في الطلب:
                  </label>
                  <textarea
                    rows={3}
                    maxLength={600}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="اكتب رأيك في الطعم وجودة التجهيز والتوصيل..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-white/10 focus:border-[#D92B2B] bg-[#16171B] text-xs sm:text-sm text-white placeholder:text-[#737373] outline-none resize-none"
                    required
                  />
                </div>

                <div className="text-[11px] text-[#BDBDBD] flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-red-400" />
                  <span>
                    سيتم النشر باسم: <strong className="text-white">{currentUser.name}</strong>
                  </span>
                </div>

                <motion.button
                  type="submit"
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.97 }}
                  disabled={isSubmitting}
                  className="w-full h-11 px-4 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-white font-extrabold text-xs sm:text-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? 'جاري نشر التقييم...' : 'نشر التقييم'}
                </motion.button>
              </form>
            ) : (
              <div className="py-6 text-center space-y-3">
                <p className="text-xs text-[#BDBDBD] leading-relaxed">
                  إضافة التقييمات متاحة للعملاء المسجلين بحساب Google الرسمي.
                </p>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={onRequireLogin}
                  className="w-full h-11 px-4 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-white font-extrabold text-xs cursor-pointer transition-colors"
                >
                  تسجيل الدخول لإضافة تقييم
                </motion.button>
              </div>
            )}
          </div>

          {/* Existing Reviews Grid */}
          <div className="lg:col-span-8">
            {reviews.length === 0 ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.97 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true, amount: 'some' }}
                className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-8 sm:p-10 text-center space-y-2.5"
              >
                <div>
                  <Utensils className="w-8 h-8 text-red-400/75 mx-auto" />
                </div>
                <h3 className="text-sm font-bold text-white">لا توجد تقييمات منشورة بعد</h3>
                <p className="text-xs text-[#BDBDBD]">
                  كن أول عميل يشارك تقييمه وتجربته مع وجبات مطعم السلطان محمود.
                </p>
              </motion.div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
                {reviews.slice(0, 12).map((rev, idx) => (
                  <motion.article
                    key={rev.id || idx}
                    initial={{ opacity: 0, y: 14, scale: 0.97 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true, amount: 'some' }}
                    whileHover={{ y: -2 }}
                    transition={{
                      duration: 0.28,
                      delay: Math.min(idx, 6) * 0.05,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className="bg-[#23252C] hover:bg-[#2A2D36] border border-white/[0.08] hover:border-red-500/35 rounded-2xl p-4 flex flex-col justify-between gap-3 transition-colors"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-[#D92B2B] text-white flex items-center justify-center font-extrabold text-xs shrink-0">
                            {(rev.customerName || 'ع').charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-sm font-bold text-white truncate">
                              {rev.customerName}
                            </h4>
                            <span className="text-[11px] text-[#8C8C8C]">
                              {formatReviewDate(rev.createdAt)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0 pt-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`w-3.5 h-3.5 ${
                                star <= (Number(rev.rating) || 5)
                                  ? 'text-amber-400 fill-amber-400'
                                  : 'text-neutral-700'
                              }`}
                            />
                          ))}
                        </div>
                      </div>

                      {rev.dishName && (
                        <div className="mt-2.5 text-[11px] font-semibold text-red-300 bg-[#241315] border border-red-500/30 rounded-lg px-2.5 py-1 inline-block">
                          {rev.dishName}
                        </div>
                      )}

                      <p className="mt-2.5 text-xs sm:text-sm text-[#D4D4D4] leading-relaxed">
                        {rev.comment}
                      </p>
                    </div>
                  </motion.article>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.section>
  );
}
