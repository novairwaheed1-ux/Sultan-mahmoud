import React, { useRef } from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Grid2x2 } from 'lucide-react';
import type { Category, Offer } from '../types';
import { isOfferCurrentlyValid } from '../utils/pricing';

interface CategoryStripProps {
  categories: Category[];
  offers: Offer[];
  activeCategory: string;
  onSelectCategory: (categoryId: string) => void;
}

export default function CategoryStrip({
  categories,
  offers,
  activeCategory,
  onSelectCategory,
}: CategoryStripProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const visibleCategories = categories
    .filter((c) => c.id !== 'all' && c.visible !== false)
    .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));

  const getCategoryDiscount = (cat: Category): number => {
    let best = Number(cat.discountPercent || 0);
    for (const offer of offers) {
      if (!isOfferCurrentlyValid(offer)) continue;
      if (
        (offer.targetType === 'all' ||
          (offer.targetType === 'category' && offer.categoryId === cat.id)) &&
        offer.discountPercent > best
      ) {
        best = offer.discountPercent;
      }
    }
    return best;
  };

  const scrollStrip = (direction: 'prev' | 'next') => {
    if (!scrollRef.current) return;
    const distance = direction === 'next' ? -320 : 320;
    scrollRef.current.scrollBy({ left: distance, behavior: 'smooth' });
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      id="categories-section"
      className="w-full bg-[#141414] border-b border-white/[0.06] py-7 sm:py-9"
      dir="rtl"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="flex items-end justify-between gap-4 mb-5">
          <div>
            <span className="text-xs font-semibold text-red-400">تصفح حسب القسم</span>
            <h2
              className="text-xl sm:text-2xl font-bold text-white mt-0.5"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              أقسام المأكولات الرئيسية
            </h2>
          </div>

          <div className="hidden md:flex items-center gap-2">
            <motion.button
              type="button"
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => scrollStrip('prev')}
              aria-label="التمرير لليمين"
              className="w-9 h-9 rounded-lg bg-[#202020] hover:bg-[#2A2A2A] border border-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </motion.button>
            <motion.button
              type="button"
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => scrollStrip('next')}
              aria-label="التمرير لليسار"
              className="w-9 h-9 rounded-lg bg-[#202020] hover:bg-[#2A2A2A] border border-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </motion.button>
          </div>
        </div>

        {/* Horizontal Category Cards Row */}
        <div
          ref={scrollRef}
          className="flex gap-3.5 sm:gap-4 overflow-x-auto no-scrollbar pb-2 pt-1 snap-x snap-mandatory"
        >
          {/* "All" Card */}
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 'some' }}
            whileHover={{ y: -4 }}
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => onSelectCategory('all')}
            className={`snap-start shrink-0 w-[132px] sm:w-[152px] h-[156px] sm:h-[170px] rounded-2xl border overflow-hidden relative flex flex-col items-center justify-center gap-2.5 p-3 transition-colors cursor-pointer ${
              activeCategory === 'all'
                ? 'bg-[#991B1B] border-red-400/60 text-white shadow-lg shadow-red-950/50'
                : 'bg-[#202020] hover:bg-[#262626] border-white/[0.08] text-[#E5E5E5]'
            }`}
          >
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                activeCategory === 'all' ? 'bg-white/15' : 'bg-[#161616] border border-white/10'
              }`}
            >
              <Grid2x2 className="w-6 h-6" />
            </div>
            <div className="text-center">
              <span className="block text-sm font-bold whitespace-nowrap">كل الأصناف</span>
              <span className="block text-[11px] opacity-80 mt-0.5 whitespace-nowrap">
                القائمة الكاملة
              </span>
            </div>
            {activeCategory === 'all' && (
              <motion.div
                layoutId="active-category-indicator"
                className="absolute bottom-2 inset-x-8 h-0.5 rounded-full bg-white"
              />
            )}
          </motion.button>

          {/* Image-First Category Cards */}
          {visibleCategories.map((cat, idx) => {
            const isActive = activeCategory === cat.id;
            const discount = getCategoryDiscount(cat);
            const imgSrc = cat.image || cat.icon || '/images/categories/syrian.jpeg';

            return (
              <motion.button
                key={cat.id}
                type="button"
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 'some' }}
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.97 }}
                transition={{
                  duration: 0.25,
                  delay: Math.min(idx, 8) * 0.03,
                  ease: [0.16, 1, 0.3, 1],
                }}
                onClick={() => onSelectCategory(cat.id)}
                className={`snap-start shrink-0 w-[144px] sm:w-[164px] h-[156px] sm:h-[170px] rounded-2xl border overflow-hidden relative flex flex-col justify-end text-right transition-colors group cursor-pointer ${
                  isActive
                    ? 'border-red-500 ring-2 ring-red-500/40 bg-[#202020]'
                    : 'border-white/[0.08] hover:border-white/20 bg-[#202020]'
                }`}
              >
                {/* Dish platter framed tightly near bottom-center so baked top ribbons are cropped out */}
                <div className="absolute inset-0 bg-[#161616] overflow-hidden">
                  <img
                    src={imgSrc}
                    alt={cat.name}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-bottom origin-bottom scale-[1.68] group-hover:scale-[1.76] transition-transform duration-300 select-none pointer-events-none"
                  />
                  {/* Bottom Dark Scrim so crisp HTML label & live badge stay readable */}
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(16,16,16,0.28) 0%, rgba(16,16,16,0.08) 44%, rgba(16,16,16,0.92) 100%)',
                    }}
                  />
                </div>

                {/* Live Discount Badge ONLY if set by Admin */}
                {discount > 0 && (
                  <span className="absolute top-2.5 right-2.5 z-10 px-2 py-0.5 rounded-md bg-[#DC2626] text-white text-[10px] font-bold shadow tabular-nums">
                    خصم {discount}%
                  </span>
                )}

                {/* Category Label */}
                <div className="relative z-10 p-3">
                  <span className="block text-sm font-bold text-white leading-snug line-clamp-1">
                    {cat.name}
                  </span>
                  {isActive ? (
                    <motion.div
                      layoutId="active-category-indicator"
                      className="h-0.5 mt-1.5 w-10 rounded-full bg-red-500"
                    />
                  ) : (
                    <div className="h-0.5 mt-1.5 w-0 group-hover:w-8 rounded-full bg-red-500/80 transition-all duration-200" />
                  )}
                </div>
              </motion.button>
            );
          })}
        </div>
      </div>
    </motion.section>
  );
}
