import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Flame,
  ShoppingBag,
  Tag,
} from 'lucide-react';
import type { Category, Offer, SiteSettings } from '../types';
import { isOfferCurrentlyValid } from '../utils/pricing';
import { HERO_BANNER_IMAGES } from '../data/storeDefaults';

interface HeroSectionProps {
  settings: SiteSettings;
  offers: Offer[];
  categories?: Category[];
  onOrderNow: () => void;
  onExploreMenu: () => void;
  onSelectOfferAction?: (categoryId?: string | null, onlyOffers?: boolean) => void;
}

interface HeroSlide {
  id: string;
  kicker: string;
  title: string;
  subtitle: string;
  badgeText?: string;
  bgImage: string;
  flipBgForRtl?: boolean;
  spotlightImage: string;
  spotlightAlt: string;
  ctaLabel: string;
  priceHighlight?: string;
  targetCategoryId?: string | null;
  filterOffersOnly?: boolean;
}

export default function HeroSection({
  settings,
  offers,
  categories = [],
  onOrderNow,
  onExploreMenu,
  onSelectOfferAction,
}: HeroSectionProps) {
  const validOffers = useMemo(
    () => offers.filter((offer) => isOfferCurrentlyValid(offer)),
    [offers]
  );

  const firstCategoryId = useMemo(
    () => categories.find((c) => c.id !== 'all' && c.visible !== false)?.id || 'shawarma-sandwiches',
    [categories]
  );

  const slides: HeroSlide[] = useMemo(() => {
    const list: HeroSlide[] = [
      // Slide 1: 20% off any Shawarma Sandwich
      {
        id: 'shawarma-20-offer',
        kicker: 'عرض قسم ساندوتشات الشاورما',
        title: settings.heroTitle || 'خصم 20% على أي ساندوتش شاورما',
        subtitle:
          settings.heroSubtitle ||
          'استمتع بشاورما الفراخ السوري في خبز الصاج المحمص أو الفرنساوي أو الصاروخ الجامبو مع التومية الكريمي الأصلية والمخلل الشامي.',
        badgeText: settings.heroOfferEnabled
          ? settings.heroOfferBadgeText || 'خصم 20% على الساندوتشات'
          : 'خصم 20% على الساندوتشات',
        bgImage: HERO_BANNER_IMAGES.shawarma,
        flipBgForRtl: false,
        spotlightImage: '/dishes/sand_shawarma.webp',
        spotlightAlt: 'ساندوتشات الشاورما السوري',
        ctaLabel: 'اطلب ساندوتش شاورما',
        priceHighlight: 'خصم 20%',
        targetCategoryId: 'shawarma-sandwiches',
      },
      // Slide 2: Roasted Chicken
      {
        id: 'roasted-chicken-offer',
        kicker: 'عرض قسم الفراخ الشواية',
        title: 'فراخ شواية على الطريقة الشامية الأصيلة',
        subtitle:
          'فراخ شواية متبلة بالأعشاب والتوابل السورية مع أرز بسمتي مبهر وبطاطس مقرمشة وتومية وعيش سوري.',
        badgeText: 'الأكثر مبيعاً يومياً',
        bgImage: HERO_BANNER_IMAGES.roastedChicken,
        flipBgForRtl: false,
        spotlightImage: '/dishes/grill_chicken.webp',
        spotlightAlt: 'فراخ شواية بالخلطة السورية',
        ctaLabel: 'تصفح الفراخ الشواية',
        priceHighlight: 'تحضير طازج',
        targetCategoryId: 'grilled-chicken',
      },
      // Slide 3: Broasted & Western Crispy Offer
      {
        id: 'broasted-western-offer',
        kicker: 'عرض قسم البروستد والوجبات الغربية',
        title: 'فرايد شيكن بروستد مقرمش بالخلطة السرية',
        subtitle:
          'وجبات بروستد 2 و4 و8 و12 قطعة مع ساندوتشات الزنجر والكرسبي والبطاطس والتومية السورية.',
        badgeText: 'تشكيلة بروستد ساخنة',
        bgImage: HERO_BANNER_IMAGES.broasted,
        flipBgForRtl: false,
        spotlightImage: '/dishes/meal_crispy.webp',
        spotlightAlt: 'وجبات بروستد وكريسبي',
        ctaLabel: 'تصفح البروستد',
        priceHighlight: 'قرمشة ذهبية',
        targetCategoryId: 'broasted',
      },
      // Slide 4: Charcoal Grill Offer
      {
        id: 'charcoal-grill-offer',
        kicker: 'عرض قسم المشويات على الفحم',
        title: 'مشويات فحم طازجة بتتبيلة السلطان الخاصة',
        subtitle:
          'فراخ مشوية على الفحم وكفتة وطرب وكباب بلدي طازج مع الأرز البسمتي والبطاطس والتومية والسلطات.',
        badgeText: 'شوي فحم مباشر',
        bgImage: HERO_BANNER_IMAGES.charcoalGrill,
        flipBgForRtl: false,
        spotlightImage: '/dishes/grill_mix.webp',
        spotlightAlt: 'المشويات على الفحم',
        ctaLabel: 'تصفح المشويات',
        priceHighlight: 'شوي فحم مباشر',
        targetCategoryId: 'grill',
      },
      // Slide 5: Fatta & Crepe Offer
      {
        id: 'fatta-crepe-offer',
        kicker: 'عرض فتة الشاورما والكريب',
        title: 'فتة شاورما بالسمن والعيش المحمص وأشهى كريب',
        subtitle:
          'أطباق فتة الشاورما والفاهيتا والزنجر وبوكسات الشاورما العربي والكريب الشامي بأصالة المذاق السوري.',
        badgeText: 'عربي · فتة · كريب',
        bgImage: HERO_BANNER_IMAGES.fattaCrepe,
        flipBgForRtl: false,
        spotlightImage: '/dishes/dish_fatta.webp',
        spotlightAlt: 'فتة الشاورما والكريب',
        ctaLabel: 'اطلب الفتة والكريب',
        priceHighlight: 'وجبات مميزة',
        targetCategoryId: 'fatta',
      },
    ];

    // Append active Admin-created offers while respecting explicit category routing
    validOffers.forEach((offer, idx) => {
      const targetCat =
        offer.targetType === 'category' && offer.categoryId
          ? categories.find((c) => c.id === offer.categoryId)
          : null;

      const visual =
        offer.bannerImage ||
        targetCat?.image ||
        targetCat?.icon ||
        (idx % 2 === 0 ? '/dishes/grill_chicken.webp' : '/dishes/sand_shawarma.webp');

      list.push({
        id: `offer-${offer.id}`,
        kicker: targetCat ? `عرض قسم ${targetCat.name}` : 'عرض خاص من مطعم السلطان محمود',
        title: offer.title,
        subtitle:
          offer.description ||
          (targetCat
            ? `استمتع بخصم ${offer.discountPercent}% لفترة محدودة على قسم ${targetCat.name}.`
            : `خصم خاص ${offer.discountPercent}% على الأصناف المختارة في مطعم السلطان محمود السوري.`),
        badgeText: `خصم ${offer.discountPercent}%`,
        bgImage: offer.bannerImage || HERO_BANNER_IMAGES.shawarma,
        flipBgForRtl: false,
        spotlightImage: visual,
        spotlightAlt: offer.title,
        ctaLabel: 'اطلب العرض الآن',
        priceHighlight: `وفر ${offer.discountPercent}%`,
        targetCategoryId: offer.categoryId || firstCategoryId,
        filterOffersOnly: offer.targetType !== 'category',
      });
    });

    return list;
  }, [validOffers, categories, firstCategoryId, settings.heroTitle, settings.heroSubtitle, settings.heroOfferEnabled, settings.heroOfferBadgeText]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const wheelLockRef = useRef<number>(0);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  const safeIndex = activeIndex % Math.max(1, slides.length);
  const currentSlide = slides[safeIndex] || slides[0];

  useEffect(() => {
    if (isPaused || slides.length <= 1) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 5500);
    return () => clearInterval(timer);
  }, [isPaused, slides.length]);

  const handlePrev = () => {
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev + 1) % slides.length);
  };

  // Smooth horizontal trackpad swipe support across Hero
  const handleWheel = (e: React.WheelEvent<HTMLElement>) => {
    if (slides.length <= 1) return;
    const absX = Math.abs(e.deltaX);
    const absY = Math.abs(e.deltaY);
    if (absX > absY && absX > 22) {
      const now = Date.now();
      if (now - wheelLockRef.current < 550) return;
      wheelLockRef.current = now;
      if (e.deltaX > 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
  };

  // Mobile / touchscreen horizontal swipe support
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
      if (diffX < 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
  };

  const handlePrimaryAction = () => {
    if (currentSlide.targetCategoryId && onSelectOfferAction) {
      onSelectOfferAction(currentSlide.targetCategoryId, false);
    } else if (currentSlide.filterOffersOnly && onSelectOfferAction) {
      onSelectOfferAction(firstCategoryId, true);
    } else {
      onOrderNow();
    }
  };

  return (
    <section
      id="hero-section"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="relative w-full bg-[#111113] border-b border-white/[0.08] overflow-hidden"
      dir="rtl"
    >
      <div className="relative w-full max-w-[1440px] mx-auto min-h-[510px] sm:min-h-[560px] lg:min-h-[600px] flex flex-col justify-between overflow-hidden bg-[#111113]">
        {/* Animated Multi-Slide Ken Burns Backdrop */}
        <AnimatePresence mode="sync">
          <motion.div
            key={`bg-${currentSlide.id}`}
            initial={{ opacity: 0, scale: 1.07 }}
            animate={{ opacity: 1, scale: 1.01 }}
            exit={{ opacity: 0 }}
            transition={{
              opacity: { duration: 0.85, ease: [0.22, 1, 0.36, 1] },
              scale: { duration: 6.2, ease: 'easeOut' },
            }}
            className="absolute inset-0 will-change-transform"
          >
            <img
              src={currentSlide.bgImage}
              alt={currentSlide.spotlightAlt}
              loading="eager"
              decoding="async"
              referrerPolicy="no-referrer"
              className={`w-full h-full object-cover object-center select-none pointer-events-none ${
                currentSlide.flipBgForRtl ? '-scale-x-100' : ''
              }`}
            />
          </motion.div>
        </AnimatePresence>

        {/* Subtle Breathing Crimson Ambient Glow */}
        <motion.div
          aria-hidden="true"
          animate={{
            scale: [0.95, 1.08, 0.95],
            opacity: [0.18, 0.32, 0.18],
          }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
          className="hidden md:block absolute left-[12%] top-[18%] w-[380px] h-[380px] rounded-full bg-[#D92B2B]/25 blur-3xl pointer-events-none"
        />

        {/* Editorial Contrast Scrims */}
        <div
          className="absolute inset-0 pointer-events-none md:hidden"
          style={{
            background:
              'linear-gradient(180deg, rgba(17,17,19,0.36) 0%, rgba(17,17,19,0.78) 48%, rgba(17,17,19,0.97) 100%)',
          }}
        />
        <div
          className="hidden md:block absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(270deg, rgba(17,17,19,0.96) 0%, rgba(17,17,19,0.88) 40%, rgba(17,17,19,0.45) 68%, rgba(17,17,19,0.22) 100%)',
          }}
        />

        {/* 2-Column Hero Stage */}
        <div className="relative z-10 w-full flex-1 px-5 sm:px-8 lg:px-14 pt-8 sm:pt-12 pb-4 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-6 items-center">
          {/* Right Column: Dynamic Discount Headline & Primary CTA */}
          <div className="lg:col-span-7 max-w-2xl text-right">
            <AnimatePresence mode="wait">
              <motion.div
                key={`copy-${currentSlide.id}`}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -14 }}
                transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-4 sm:space-y-5"
              >
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="font-bold text-red-400 inline-flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5" />
                    <span>{currentSlide.kicker}</span>
                  </span>

                  {currentSlide.badgeText && (
                    <>
                      <span className="text-white/25" aria-hidden="true">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#D92B2B] text-white font-extrabold shadow-sm shadow-red-950/50">
                        <Tag className="w-3 h-3" />
                        <span>{currentSlide.badgeText}</span>
                      </span>
                    </>
                  )}
                </div>

                <h1
                  className="text-3xl sm:text-4xl lg:text-[46px] font-bold text-white leading-[1.2] tracking-tight text-balance"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {currentSlide.title}
                </h1>

                <p className="text-sm sm:text-base text-[#D4D4D4] leading-relaxed max-w-xl">
                  {currentSlide.subtitle}
                </p>

                {/* Primary & Secondary Clean Actions */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.97 }}
                    transition={{ duration: 0.16 }}
                    onClick={handlePrimaryAction}
                    className="h-12 px-6 sm:px-7 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-red-950/45 transition-colors cursor-pointer focus:outline-none"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>{currentSlide.ctaLabel}</span>
                  </motion.button>

                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    transition={{ duration: 0.16 }}
                    onClick={onExploreMenu}
                    className="h-12 px-6 sm:px-7 rounded-xl bg-[#1B1C20]/90 hover:bg-[#23252C] border border-white/15 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer focus:outline-none"
                  >
                    <span>تصفح الأقسام</span>
                    <ArrowLeft className="w-4 h-4 text-red-400" />
                  </motion.button>
                </div>

                {/* Clean Metadata Strip */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 text-xs text-[#BDBDBD] font-medium">
                  <span>عروض حصرية على الأقسام</span>
                  <span aria-hidden="true">·</span>
                  <span>أطباق طازجة على الفحم</span>
                  <span aria-hidden="true">·</span>
                  <span>توصيل سريع لديروط</span>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Left Column: Floating Animated Dish & Category Offer Stage */}
          <div className="lg:col-span-5 flex flex-col items-center lg:items-end justify-center">
            <AnimatePresence mode="wait">
              <motion.div
                key={`stage-${currentSlide.id}`}
                initial={{ opacity: 0, scale: 0.92, y: 16 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: -12 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                onClick={handlePrimaryAction}
                className="relative w-full max-w-[360px] bg-[#1B1C20]/92 backdrop-blur-md border border-white/[0.1] hover:border-[#D92B2B]/55 rounded-3xl p-5 shadow-2xl shadow-black/65 cursor-pointer group transition-colors"
              >
                {/* Live Slide Timer Bar */}
                {!isPaused && slides.length > 1 && (
                  <div className="absolute top-0 inset-x-5 h-[2px] bg-white/10 overflow-hidden rounded-full">
                    <motion.div
                      key={`progress-${currentSlide.id}-${safeIndex}`}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 5.5, ease: 'linear' }}
                      style={{ transformOrigin: '100% 50%' }}
                      className="w-full h-full bg-[#D92B2B]"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-xs font-bold text-red-400">
                    {validOffers.length > 0 ? 'عرض متاح الآن' : 'اختيار السلطان'}
                  </span>
                  {currentSlide.priceHighlight && (
                    <span className="text-[11px] font-extrabold text-white bg-[#D92B2B] px-2.5 py-0.5 rounded-md tabular-nums">
                      {currentSlide.priceHighlight}
                    </span>
                  )}
                </div>

                {/* Gently Floating Dish Photography with Obsidian Radial Spotlight */}
                <motion.div
                  animate={{ y: [0, -7, 0] }}
                  transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
                  className="relative w-full aspect-[4/3] rounded-2xl bg-[radial-gradient(circle_at_center,_#252730_0%,_#17181D_75%,_#131419_100%)] border border-white/[0.06] flex items-center justify-center p-4 overflow-hidden"
                >
                  <img
                    src={currentSlide.spotlightImage}
                    alt={currentSlide.spotlightAlt}
                    loading="eager"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className={`w-full h-full select-none pointer-events-none transition-transform duration-300 group-hover:scale-105 ${
                      currentSlide.spotlightImage.includes('/categories/') ||
                      currentSlide.spotlightImage.includes('/assets/aistudio/') ||
                      currentSlide.spotlightImage.startsWith('data:')
                        ? 'object-cover rounded-xl'
                        : 'object-contain drop-shadow-[0_18px_28px_rgba(0,0,0,0.75)]'
                    }`}
                  />
                </motion.div>

                <div className="mt-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-white truncate">
                      {currentSlide.spotlightAlt}
                    </h2>
                    <p className="text-xs text-[#BDBDBD] truncate mt-0.5">
                      اضغط للانتقال للقسم والطلب المباشر
                    </p>
                  </div>
                  <span className="w-9 h-9 rounded-xl bg-[#D92B2B] group-hover:bg-[#EF4444] text-white flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:-translate-x-1">
                    <ArrowLeft className="w-4 h-4" />
                  </span>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* Centered Bottom Pagination Dots + Arrow Switchers */}
        {slides.length > 1 && (
          <div className="relative z-10 w-full pb-5 pt-2 px-5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="العرض السابق"
              className="w-8 h-8 rounded-lg bg-[#1B1C20]/90 hover:bg-[#23252C] border border-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <div className="flex items-center justify-center gap-2 bg-[#16171B]/85 border border-white/10 px-3 py-1.5 rounded-full backdrop-blur-sm">
              {slides.map((sl, idx) => {
                const active = idx === safeIndex;
                return (
                  <button
                    key={sl.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`عرض ${sl.title}`}
                    className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                      active
                        ? 'w-8 bg-[#D92B2B]'
                        : 'w-2.5 bg-white/25 hover:bg-white/50'
                    }`}
                  />
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleNext}
              aria-label="العرض التالي"
              className="w-8 h-8 rounded-lg bg-[#1B1C20]/90 hover:bg-[#23252C] border border-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
