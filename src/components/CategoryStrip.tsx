import React, { useRef } from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Category, Offer } from '../types';
import { isOfferCurrentlyValid } from '../utils/pricing';
import { HERO_BANNER_IMAGES } from '../data/storeDefaults';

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
    const distance = direction === 'next' ? -340 : 340;
    scrollRef.current.scrollBy({ left: distance, behavior: 'smooth' });
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      id="categories-section"
      className="w-full bg-[#16171B] border-b border-white/[0.06] py-7 sm:py-9"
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
              className="w-9 h-9 rounded-lg bg-[#23252C] hover:bg-[#2C2E36] border border-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </motion.button>
            <motion.button
              type="button"
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => scrollStrip('next')}
              aria-label="التمرير لليسار"
              className="w-9 h-9 rounded-lg bg-[#23252C] hover:bg-[#2C2E36] border border-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </motion.button>
          </div>
        </div>

        {/* Horizontal Category Cards Row (Strictly category-by-category, no "All" card) */}
        <div
          ref={scrollRef}
          className="flex gap-3.5 sm:gap-4 overflow-x-auto no-scrollbar pb-2 pt-1 snap-x snap-mandatory"
        >
          {visibleCategories.map((cat, idx) => {
            const isActive = activeCategory === cat.id;
            const discount = getCategoryDiscount(cat);
            const imgSrc = cat.image || cat.icon || HERO_BANNER_IMAGES.shawarma;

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
                className={`snap-start shrink-0 w-[172px] sm:w-[196px] rounded-2xl border overflow-hidden relative flex flex-col text-right transition-colors group cursor-pointer ${
                  isActive
                    ? 'border-[#D92B2B] ring-2 ring-[#D92B2B]/40 bg-[#1B1C20]'
                    : 'border-white/[0.08] hover:border-[#D92B2B]/45 bg-[#1B1C20]'
                }`}
              >
                {/* Full Unclipped Category Visual Container */}
                <div className="relative w-full h-[108px] sm:h-[120px] bg-[#111113] overflow-hidden">
                  <img
                    src={imgSrc}
                    alt={cat.name}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300 select-none pointer-events-none"
                  />

                  {/* Live Discount Badge ONLY if set by Admin */}
                  {discount > 0 && (
                    <span className="absolute top-2 right-2 z-10 px-2 py-0.5 rounded-md bg-[#D92B2B] text-white text-[10px] font-extrabold shadow tabular-nums">
                      خصم {discount}%
                    </span>
                  )}
                </div>

                {/* Category Label Footer */}
                <div className="px-3 py-2.5 bg-[#1B1C20] border-t border-white/[0.06] flex-1 flex flex-col justify-between">
                  <span
                    className={`block text-xs sm:text-sm font-bold leading-snug line-clamp-1 ${
                      isActive ? 'text-red-300' : 'text-white group-hover:text-red-200'
                    }`}
                  >
                    {cat.name}
                  </span>
                  {isActive ? (
                    <motion.div
                      layoutId="active-category-indicator"
                      className="h-0.5 mt-1.5 w-10 rounded-full bg-[#D92B2B]"
                    />
                  ) : (
                    <div className="h-0.5 mt-1.5 w-0 group-hover:w-8 rounded-full bg-[#D92B2B]/80 transition-all duration-200" />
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
