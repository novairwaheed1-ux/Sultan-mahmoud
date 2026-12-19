import React from 'react';
import { motion } from 'motion/react';
import { Tag, Calendar, ArrowLeft, Flame } from 'lucide-react';
import type { Category, Offer } from '../types';
import { isOfferCurrentlyValid } from '../utils/pricing';

interface SpecialOffersSectionProps {
  offers: Offer[];
  categories: Category[];
  onApplyOfferCategory: (categoryId: string) => void;
}

export default function SpecialOffersSection({
  offers,
  categories,
  onApplyOfferCategory,
}: SpecialOffersSectionProps) {
  const validOffers = offers.filter((offer) => isOfferCurrentlyValid(offer));

  if (validOffers.length === 0) {
    return null;
  }

  const fallbackCategoryId =
    categories.find((c) => c.id !== 'all' && c.visible !== false)?.id || 'grilled-chicken';

  return (
    <motion.section
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      id="offers-section"
      className="w-full bg-[#16171B] border-y border-white/[0.06] py-8 sm:py-11 relative overflow-hidden"
      dir="rtl"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[520px] h-48 rounded-full bg-[#D92B2B]/15 opacity-25 blur-3xl"
      />

      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-10 relative z-10">
        <div className="flex items-end justify-between gap-4 mb-5 sm:mb-7">
          <div>
            <motion.span
              initial={{ opacity: 0, x: 10 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, amount: 'some' }}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-red-400"
            >
              <Flame className="w-3.5 h-3.5 fill-red-400/30 text-red-400" />
              <span>خصومات فعالة الآن</span>
            </motion.span>
            <h2
              className="text-xl sm:text-2xl font-bold text-white mt-0.5"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              العروض الخاصة
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {validOffers.map((offer, idx) => {
            const cat =
              offer.targetType === 'category' && offer.categoryId
                ? categories.find((c) => c.id === offer.categoryId)
                : null;
            const targetLabel =
              offer.targetType === 'all'
                ? 'يسري على جميع أقسام المنيو'
                : cat
                ? `يسري على قسم ${cat.name}`
                : 'يسري على وجبات مختارة';

            return (
              <motion.div
                key={offer.id}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 'some' }}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.99 }}
                transition={{
                  duration: 0.3,
                  delay: Math.min(idx, 6) * 0.06,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="bg-[#23252C] border border-[#D92B2B]/35 hover:border-red-400/70 rounded-2xl overflow-hidden flex flex-col justify-between relative shadow-xl shadow-black/40 group transition-colors"
              >
                {offer.bannerImage && (
                  <div className="relative w-full aspect-[16/9] bg-[#111113] overflow-hidden">
                    <img
                      src={offer.bannerImage}
                      alt={offer.title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover select-none transition-transform duration-500 ease-out group-hover:scale-[1.02]"
                    />
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background:
                          'linear-gradient(180deg, rgba(17,17,19,0.08) 0%, rgba(35,37,44,0.85) 100%)',
                      }}
                    />
                    <span className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#D92B2B] text-white text-xs font-extrabold shadow-lg tabular-nums">
                      <Tag className="w-3.5 h-3.5" />
                      <span>خصم {offer.discountPercent}%</span>
                    </span>
                  </div>
                )}

                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3.5">
                  <div className="space-y-2">
                    {!offer.bannerImage && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#D92B2B] text-white text-xs font-extrabold tabular-nums">
                          <Tag className="w-3.5 h-3.5" />
                          <span>خصم {offer.discountPercent}%</span>
                        </span>
                        {offer.endDate && (
                          <span className="text-[11px] text-[#BDBDBD] flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-red-400" />
                            <span>حتى {offer.endDate}</span>
                          </span>
                        )}
                      </div>
                    )}

                    {offer.bannerImage && offer.endDate && (
                      <div className="flex items-center justify-end">
                        <span className="text-[11px] text-[#BDBDBD] flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-red-400" />
                          <span>حتى {offer.endDate}</span>
                        </span>
                      </div>
                    )}

                    <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
                      {offer.title}
                    </h3>
                    {offer.description && (
                      <p className="text-xs sm:text-sm text-[#BDBDBD] leading-relaxed">
                        {offer.description}
                      </p>
                    )}
                    <p className="text-xs font-semibold text-red-300">{targetLabel}</p>
                  </div>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => onApplyOfferCategory(offer.categoryId || fallbackCategoryId)}
                    className="w-full h-11 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-md shadow-red-950/30"
                  >
                    <span>عرض الأصناف المشمولة</span>
                    <ArrowLeft className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-1" />
                  </motion.button>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </motion.section>
  );
}
