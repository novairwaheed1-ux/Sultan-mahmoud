import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Category, Offer, SiteSettings } from '../types';
import { HERO_BANNER_IMAGES } from '../data/storeDefaults';

interface HeroSectionProps {
  settings?: SiteSettings;
  offers?: Offer[];
  categories?: Category[];
  onOrderNow: () => void;
  onExploreMenu: () => void;
  onSelectOfferAction?: (categoryId?: string | null, onlyOffers?: boolean) => void;
}

interface HeroSlide {
  id: string;
  image: string;
  altText: string;
  targetCategoryId?: string | null;
  filterOffersOnly?: boolean;
}

export default function HeroSection({
  onOrderNow,
  onSelectOfferAction,
}: HeroSectionProps) {
  const slides: HeroSlide[] = useMemo(() => {
    return [
      {
        id: 'promo-broasted-15',
        image: HERO_BANNER_IMAGES.broastedOffer,
        altText: 'عرض خاص خصم على البروستد - مطعم السلطان محمود السوري',
        targetCategoryId: 'broasted',
      },
      {
        id: 'promo-grilled-chicken-20',
        image: HERO_BANNER_IMAGES.grilledChickenOffer,
        altText: 'خصم على الفراخ الشواية بأنواعها - مطعم السلطان محمود السوري',
        targetCategoryId: 'grilled-chicken',
      },
      {
        id: 'promo-crepe-2-plus-1',
        image: HERO_BANNER_IMAGES.crepeOffer,
        altText: 'عرض خاص الكريب - مطعم السلطان محمود السوري',
        targetCategoryId: 'crepe',
      },
    ];
  }, []);

  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [isPaused, setIsPaused] = useState(false);
  const wheelLockRef = useRef<number>(0);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  const safeIndex = activeIndex % Math.max(1, slides.length);
  const currentSlide = slides[safeIndex] || slides[0];

  useEffect(() => {
    if (isPaused || slides.length <= 1) return;
    const timer = setInterval(() => {
      setDirection(1);
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 5500);
    return () => clearInterval(timer);
  }, [isPaused, slides.length]);

  const handlePrev = () => {
    setDirection(-1);
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const handleNext = () => {
    setDirection(1);
    setActiveIndex((prev) => (prev + 1) % slides.length);
  };

  const handleGoTo = (idx: number) => {
    setDirection(idx >= safeIndex ? 1 : -1);
    setActiveIndex(idx);
  };

  const handleWheel = (e: React.WheelEvent<HTMLElement>) => {
    if (slides.length <= 1) return;
    const absX = Math.abs(e.deltaX);
    const absY = Math.abs(e.deltaY);
    if (absX > absY && absX > 22) {
      const now = Date.now();
      if (now - wheelLockRef.current < 550) return;
      wheelLockRef.current = now;
      if (e.deltaX > 0) handleNext();
      else handlePrev();
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    if (slides.length <= 1 || touchStartXRef.current === null || touchStartYRef.current === null) {
      return;
    }
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const endY = e.changedTouches[0]?.clientY ?? touchStartYRef.current;
    const diffX = endX - touchStartXRef.current;
    const diffY = endY - touchStartYRef.current;

    touchStartXRef.current = null;
    touchStartYRef.current = null;

    if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > 45) {
      if (diffX < 0) handleNext();
      else handlePrev();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handleNext();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      handlePrev();
    }
  };

  const handleBannerClick = () => {
    if (currentSlide.targetCategoryId && onSelectOfferAction) {
      onSelectOfferAction(currentSlide.targetCategoryId, false);
    } else {
      onOrderNow();
    }
  };

  return (
    <section
      id="hero-section"
      aria-label="العروض الرئيسية لمطعم السلطان محمود السوري"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      className="w-full bg-[#111113] border-b border-white/[0.06] outline-none"
      dir="rtl"
    >
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-4 sm:pt-5 pb-4">
        {/* Framed Clean Promo Carousel (Zero Overlaid Text, Buttons, or Scrims) */}
        <div className="relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#16171B] shadow-[0_16px_40px_rgba(0,0,0,0.45)] group">
          <div className="relative w-full aspect-[16/7.6] sm:aspect-[16/6.2] lg:aspect-[16/5.6] overflow-hidden bg-[#16171B]">
            <AnimatePresence initial={false} mode="sync" custom={direction}>
              <motion.button
                key={currentSlide.id}
                type="button"
                onClick={handleBannerClick}
                aria-label={currentSlide.altText}
                custom={direction}
                initial={{ opacity: 0, x: direction > 0 ? -16 : 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction > 0 ? 16 : -16 }}
                transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0 w-full h-full block cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D92B2B]"
              >
                <img
                  src={currentSlide.image}
                  alt={currentSlide.altText}
                  loading="eager"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center select-none transition-transform duration-700 ease-out group-hover:scale-[1.008]"
                />
              </motion.button>
            </AnimatePresence>
          </div>

          {/* Minimal Edge Navigation Buttons */}
          {slides.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrev();
                }}
                aria-label="العرض السابق"
                className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-[#111113]/75 hover:bg-[#D92B2B] border border-white/15 text-white items-center justify-center backdrop-blur-sm opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-all cursor-pointer shadow-lg"
              >
                <ChevronRight className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleNext();
                }}
                aria-label="العرض التالي"
                className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-[#111113]/75 hover:bg-[#D92B2B] border border-white/15 text-white items-center justify-center backdrop-blur-sm opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-all cursor-pointer shadow-lg"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            </>
          )}
        </div>

        {/* External KFC-Style Centered Pagination Strip Below the Banner */}
        {slides.length > 1 && (
          <div className="pt-3.5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="العرض السابق"
              className="sm:hidden w-8 h-8 rounded-lg bg-[#1B1C20] hover:bg-[#23252C] border border-white/[0.08] text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <div className="flex items-center justify-center gap-2">
              {slides.map((sl, idx) => {
                const active = idx === safeIndex;
                return (
                  <button
                    key={sl.id}
                    type="button"
                    onClick={() => handleGoTo(idx)}
                    aria-label={sl.altText}
                    aria-current={active ? 'true' : undefined}
                    className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                      active
                        ? 'w-7 bg-[#D92B2B] shadow-sm shadow-red-950/60'
                        : 'w-2 bg-white/30 hover:bg-white/60'
                    }`}
                  />
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleNext}
              aria-label="العرض التالي"
              className="sm:hidden w-8 h-8 rounded-lg bg-[#1B1C20] hover:bg-[#23252C] border border-white/[0.08] text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
