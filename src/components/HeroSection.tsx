import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import type { Category, Offer, SiteSettings } from '../types';
import { DEFAULT_HERO_SLIDES, HERO_BANNER_IMAGES } from '../data/storeDefaults';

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
  fallbackImage: string;
  altText: string;
  badge: string;
  headline: string;
  subline: string;
  targetCategoryId?: string | null;
}

const GUARANTEED_HERO_FALLBACK =
  '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp';

export default function HeroSection({
  settings,
  categories,
  onOrderNow,
  onSelectOfferAction,
}: HeroSectionProps) {
  const slides: HeroSlide[] = useMemo(() => {
    const configured =
      Array.isArray(settings?.heroSlides) && settings.heroSlides.length > 0
        ? settings.heroSlides
        : null;

    if (configured) {
      return configured.slice(0, 5).map((sl, idx) => {
        const catName = sl.targetCategoryId
          ? categories?.find((c) => c.id === sl.targetCategoryId)?.name
          : '';
        const cleanHeadline = (sl.headline || '').trim();
        const cleanSubline = (sl.subline || '').trim();
        return {
          id: sl.id || `hero-slide-${idx + 1}`,
          image: sl.image?.trim() || DEFAULT_HERO_SLIDES[idx % DEFAULT_HERO_SLIDES.length].image,
          fallbackImage:
            DEFAULT_HERO_SLIDES[idx % DEFAULT_HERO_SLIDES.length].image || GUARANTEED_HERO_FALLBACK,
          altText: `${cleanHeadline || catName || 'عرض مطعم السلطان محمود السوري'} - مطعم السلطان محمود السوري`,
          badge: (sl.badge || '').trim(),
          headline: cleanHeadline,
          subline: cleanSubline,
          targetCategoryId: sl.targetCategoryId || null,
        };
      });
    }

    const getCatDiscount = (id: string, defDiscount: number) => {
      const found = categories?.find((c) => c.id === id);
      const val = Number(found?.discountPercent ?? defDiscount);
      return val > 1 ? val : defDiscount;
    };

    const broastedDiscount = getCatDiscount('broasted', 10);
    const grilledDiscount = getCatDiscount('grilled-chicken', 15);
    const crepeDiscount = getCatDiscount('crepe', 10);

    return [
      {
        id: 'promo-broasted-offer',
        image: HERO_BANNER_IMAGES.broastedOffer,
        fallbackImage: '/assets/aistudio/image_0c34e7411984_6f1359f7.webp',
        altText: 'عرض خاص خصم على البروستد - مطعم السلطان محمود السوري',
        badge: `خصم ${broastedDiscount}%`,
        headline: '',
        subline: '',
        targetCategoryId: 'broasted',
      },
      {
        id: 'promo-grilled-chicken-offer',
        image: HERO_BANNER_IMAGES.grilledChickenOffer,
        fallbackImage: GUARANTEED_HERO_FALLBACK,
        altText: 'خصم على الفراخ الشواية بأنواعها - مطعم السلطان محمود السوري',
        badge: `خصم ${grilledDiscount}%`,
        headline: '',
        subline: '',
        targetCategoryId: 'grilled-chicken',
      },
      {
        id: 'promo-crepe-offer',
        image: HERO_BANNER_IMAGES.crepeOffer,
        fallbackImage: '/assets/aistudio/Unknown-14_70521bd2.webp',
        altText: 'عرض خاص الكريب - مطعم السلطان محمود السوري',
        badge: `خصم ${crepeDiscount}%`,
        headline: '',
        subline: '',
        targetCategoryId: 'crepe',
      },
      {
        id: 'promo-arabic-meals-offer',
        image: HERO_BANNER_IMAGES.arabicMealsOffer,
        fallbackImage: '/assets/aistudio/Unknown-13_180cecda.webp',
        altText: 'وجبات شاورما عربي على أصولها - مطعم السلطان محمود السوري',
        badge: '',
        headline: '',
        subline: '',
        targetCategoryId: 'shawarma-meals',
      },
    ];
  }, [settings?.heroSlides, categories]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [isPaused, setIsPaused] = useState(false);
  const [loadedMap, setLoadedMap] = useState<Record<string, boolean>>({});
  const [brokenMap, setBrokenMap] = useState<Record<string, boolean>>({});
  const wheelLockRef = useRef<number>(0);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  const safeIndex = activeIndex % Math.max(1, slides.length);
  const currentSlide = slides[safeIndex] || slides[0];

  const resolvedImageSrc = brokenMap[currentSlide.id]
    ? currentSlide.fallbackImage || GUARANTEED_HERO_FALLBACK
    : currentSlide.image;
  const isCurrentLoaded = Boolean(loadedMap[currentSlide.id]);
  const hasTextOverlay = Boolean(currentSlide.headline || currentSlide.subline);

  // Preload all hero slides immediately for zero-flicker transitions
  useEffect(() => {
    if (typeof window === 'undefined') return;
    slides.forEach((sl) => {
      const img = new window.Image();
      img.decoding = 'async';
      img.src = sl.image;
      img.onload = () => {
        setLoadedMap((prev) => (prev[sl.id] ? prev : { ...prev, [sl.id]: true }));
      };
      img.onerror = () => {
        setBrokenMap((prev) => (prev[sl.id] ? prev : { ...prev, [sl.id]: true }));
        setLoadedMap((prev) => (prev[sl.id] ? prev : { ...prev, [sl.id]: true }));
      };
    });
  }, [slides]);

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
      <div className="w-full max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-10 pt-3 sm:pt-4 pb-3.5">
        <div className="relative rounded-2xl overflow-hidden border border-white/[0.1] bg-[#F7F1E5] shadow-[0_16px_40px_rgba(0,0,0,0.45)] group">
          <div className="relative w-full aspect-[2.36/1] overflow-hidden bg-[#F7F1E5]">
            {!isCurrentLoaded && (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-l from-[#1B1C22] via-[#24262F] to-[#1B1C22] animate-pulse"
              />
            )}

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
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0 w-full h-full block cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D92B2B] text-right"
              >
                <img
                  src={resolvedImageSrc}
                  alt={currentSlide.altText}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onLoad={() =>
                    setLoadedMap((prev) =>
                      prev[currentSlide.id] ? prev : { ...prev, [currentSlide.id]: true }
                    )
                  }
                  onError={(e) => {
                    const imgEl = e.currentTarget;
                    if (!brokenMap[currentSlide.id]) {
                      setBrokenMap((prev) => ({ ...prev, [currentSlide.id]: true }));
                    } else if (!imgEl.src.endsWith(GUARANTEED_HERO_FALLBACK)) {
                      imgEl.src = GUARANTEED_HERO_FALLBACK;
                    }
                    setLoadedMap((prev) => ({ ...prev, [currentSlide.id]: true }));
                  }}
                  className="w-full h-full object-cover object-center select-none transition-transform duration-700 ease-out group-hover:scale-[1.01]"
                />

                {hasTextOverlay ? (
                  <>
                    {/* Smooth edge vignette + clean offer caption for text-overlay banners */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#111113]/92 via-[#111113]/30 to-transparent"
                    />

                    <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6 lg:p-8 flex flex-wrap items-end justify-between gap-3">
                      <div className="space-y-1.5 max-w-xl">
                        {currentSlide.badge && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#D92B2B] text-white text-[11px] sm:text-xs font-extrabold shadow-lg">
                            <Flame className="w-3.5 h-3.5" />
                            <span>{currentSlide.badge}</span>
                          </span>
                        )}
                        {currentSlide.headline && (
                          <h2
                            className="text-base sm:text-2xl lg:text-3xl font-extrabold text-white drop-shadow leading-snug"
                            style={{ fontFamily: 'var(--font-display)' }}
                          >
                            {currentSlide.headline}
                          </h2>
                        )}
                        {currentSlide.subline && (
                          <p className="hidden sm:block text-xs sm:text-sm text-[#E5E5E5]/90 font-medium">
                            {currentSlide.subline}
                          </p>
                        )}
                      </div>

                      <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D92B2B] group-hover:bg-[#EF4444] text-white text-xs sm:text-sm font-extrabold shadow-lg transition-colors shrink-0">
                        <span>اطلب العرض الآن</span>
                        <ArrowLeft className="w-4 h-4" />
                      </span>
                    </div>
                  </>
                ) : (
                  /* Pre-designed artwork banner: keep Arabic calligraphy 100% unobstructed with a compact corner CTA */
                  <div className="absolute bottom-2 left-2 sm:bottom-3.5 sm:left-4 z-10 flex items-center gap-1.5 sm:gap-2">
                    {currentSlide.badge && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-3 sm:py-1.5 rounded-lg bg-[#111113]/85 text-white border border-white/15 text-[9.5px] sm:text-xs font-extrabold shadow-md backdrop-blur-sm">
                        <Flame className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#EF4444]" />
                        <span>{currentSlide.badge}</span>
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 sm:px-4 sm:py-1.5 rounded-lg sm:rounded-xl bg-[#D92B2B] group-hover:bg-[#EF4444] text-white text-[10px] sm:text-xs font-extrabold shadow-lg transition-colors">
                      <span>اطلب العرض الآن</span>
                      <ArrowLeft className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                    </span>
                  </div>
                )}
              </motion.button>
            </AnimatePresence>
          </div>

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
