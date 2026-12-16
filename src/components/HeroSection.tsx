import React, { useEffect, useMemo, useState } from 'react';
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
import syrianFeastHero from '../assets/images/syrian_feast_hero_1797439090706.jpg';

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

  const defaultBackdrop =
    !settings.heroImage || settings.heroImage === '/images/hero-main.jpeg'
      ? syrianFeastHero
      : settings.heroImage;

  const slides: HeroSlide[] = useMemo(() => {
    const list: HeroSlide[] = [];

    // 1. Live Admin-Created Daily Offers (Top Priority in Hero Slider)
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
        kicker: 'عرض حصري متاح اليوم',
        title: offer.title,
        subtitle:
          offer.description ||
          (targetCat
            ? `استمتع بخصم ${offer.discountPercent}% لفترة محدودة على قسم ${targetCat.name}.`
            : `خصم خاص ${offer.discountPercent}% على طلباتك اليومية في مطعم السلطان محمود السوري.`),
        badgeText: `خصم ${offer.discountPercent}% اليوم`,
        bgImage: offer.bannerImage || defaultBackdrop,
        spotlightImage: visual,
        spotlightAlt: offer.title,
        ctaLabel: 'اطلب العرض الآن',
        priceHighlight: `وفر ${offer.discountPercent}%`,
        targetCategoryId: offer.categoryId || null,
        filterOffersOnly: offer.targetType !== 'category',
      });
    });

    // 2. Signature Main Syrian Feast Slide
    const maxCatDiscount = categories.reduce(
      (max, c) => Math.max(max, Number(c.discountPercent || 0)),
      0
    );
    list.push({
      id: 'syrian-feast-main',
      kicker: 'مطعم السلطان محمود السوري · ديروط',
      title: settings.heroTitle,
      subtitle: settings.heroSubtitle,
      badgeText:
        settings.heroOfferEnabled && settings.heroOfferBadgeText
          ? settings.heroOfferBadgeText
          : maxCatDiscount > 0
          ? `خصومات يومية حتى ${maxCatDiscount}%`
          : undefined,
      bgImage: defaultBackdrop,
      spotlightImage: '/dishes/grill_chicken.webp',
      spotlightAlt: 'فرخة مشوية على الطريقة السورية',
      ctaLabel: 'اطلب الآن',
    });

    // 3. Daily Exclusive Grilled Chicken & Charcoal Spotlight
    list.push({
      id: 'daily-charcoal-grill',
      kicker: 'عروض المشويات على الفحم اليومية',
      title: 'فراخ شواية ومشويات فحم بطعم شامي أصيل',
      subtitle:
        'فراخ متبلة على الفحم وكفتة وطرب وكباب طازج يقدم مع الأرز البسمتي والبطاطس والتومية السورية.',
      badgeText: 'الأكثر طلباً اليوم',
      bgImage: defaultBackdrop,
      spotlightImage: '/dishes/grill_mix.webp',
      spotlightAlt: 'مشويات مشكلة على الفحم',
      ctaLabel: 'تصفح المشويات',
      priceHighlight: 'طازج يومياً',
      targetCategoryId: 'grill',
    });

    // 4. Daily Exclusive Syrian Shawarma & Fatta Spotlight
    list.push({
      id: 'daily-syrian-shawarma',
      kicker: 'الخلطة الشامية الأصلية',
      title: 'شاورما سوري وفتة السلطان بتومية كريمي',
      subtitle:
        'وجبات شاورما عربي سنجل ودوبل وعائلي، صاج وفرنساوي، مع فتة الشاورما المحمصة الساخنة.',
      badgeText: 'تحضير فوري',
      bgImage: defaultBackdrop,
      spotlightImage: '/dishes/dish_fatta.webp',
      spotlightAlt: 'فتة شاورما فراخ سوري',
      ctaLabel: 'اطلب الشاورما',
      priceHighlight: 'خبز صاج طازج',
      targetCategoryId: 'shawarma-meals',
    });

    return list;
  }, [validOffers, categories, defaultBackdrop, settings]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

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

  const handlePrimaryAction = () => {
    if (currentSlide.targetCategoryId && onSelectOfferAction) {
      onSelectOfferAction(currentSlide.targetCategoryId, false);
    } else if (currentSlide.filterOffersOnly && onSelectOfferAction) {
      onSelectOfferAction(null, true);
    } else {
      onOrderNow();
    }
  };

  return (
    <section
      id="hero-section"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="relative w-full bg-[#101010] border-b border-white/[0.08] overflow-hidden"
      dir="rtl"
    >
      <div className="relative w-full max-w-[1440px] mx-auto min-h-[480px] sm:min-h-[530px] lg:min-h-[580px] flex items-center overflow-hidden bg-[#101010]">
        {/* Animated Multi-Slide Ken Burns Backdrop (Never Static) */}
        <AnimatePresence mode="sync">
          <motion.div
            key={`bg-${currentSlide.id}`}
            initial={{ opacity: 0, scale: 1.08 }}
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
              className="w-full h-full object-cover object-[24%_center] sm:object-left select-none pointer-events-none"
            />
          </motion.div>
        </AnimatePresence>

        {/* Subtle Breathing Warm Crimson Ember Accent */}
        <motion.div
          aria-hidden="true"
          animate={{
            scale: [0.95, 1.08, 0.95],
            opacity: [0.22, 0.38, 0.22],
          }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
          className="hidden md:block absolute left-[10%] top-[18%] w-[360px] h-[360px] rounded-full bg-[#991B1B]/30 blur-3xl pointer-events-none"
        />

        {/* Editorial Contrast Scrims */}
        <div
          className="absolute inset-0 pointer-events-none md:hidden"
          style={{
            background:
              'linear-gradient(180deg, rgba(16,16,16,0.32) 0%, rgba(16,16,16,0.72) 48%, rgba(16,16,16,0.97) 100%)',
          }}
        />
        <div
          className="hidden md:block absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(270deg, rgba(16,16,16,0.97) 0%, rgba(16,16,16,0.88) 38%, rgba(16,16,16,0.48) 65%, rgba(16,16,16,0.22) 100%)',
          }}
        />

        {/* 2-Column Hero Layout (RTL Right Editorial Copy + Left Animated Spotlight Card) */}
        <div className="relative z-10 w-full px-5 sm:px-8 lg:px-14 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-6 items-center">
          {/* Right Column: Dynamic Slide Headline, Offers Highlight & Primary CTA */}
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
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#991B1B] text-white font-bold shadow-sm">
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
                    className="h-12 px-6 sm:px-7 rounded-xl bg-[#991B1B] hover:bg-[#B91C1C] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-red-950/50 transition-colors cursor-pointer focus:outline-none"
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
                    className="h-12 px-6 sm:px-7 rounded-xl bg-[#1D1D1D]/90 hover:bg-[#272727] border border-white/15 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer focus:outline-none"
                  >
                    <span>استكشف المنيو</span>
                    <ArrowLeft className="w-4 h-4 text-red-400" />
                  </motion.button>
                </div>

                {/* Clean Metadata Strip (No Static Pills) */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 text-xs text-[#BDBDBD] font-medium">
                  <span>عروض حصرية يومياً</span>
                  <span aria-hidden="true">·</span>
                  <span>أطباق طازجة على الفحم</span>
                  <span aria-hidden="true">·</span>
                  <span>توصيل سريع لديروط</span>
                </div>
              </motion.div>
            </AnimatePresence>

            {/* Interactive Slide Switcher & Progress Bar */}
            {slides.length > 1 && (
              <div className="mt-6 flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handlePrev}
                    aria-label="العرض السابق"
                    className="w-8 h-8 rounded-lg bg-[#1A1A1A]/90 hover:bg-[#272727] border border-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNext}
                    aria-label="العرض التالي"
                    className="w-8 h-8 rounded-lg bg-[#1A1A1A]/90 hover:bg-[#272727] border border-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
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
                            ? 'w-8 bg-[#DC2626]'
                            : 'w-2.5 bg-white/25 hover:bg-white/50'
                        }`}
                      />
                    );
                  })}
                </div>

                <span className="text-[11px] text-[#9E9E9E] font-medium tabular-nums mr-1">
                  {safeIndex + 1} / {slides.length}
                </span>
              </div>
            )}
          </div>

          {/* Left Column: Floating Animated Daily Dish & Exclusive Offer Stage */}
          <div className="lg:col-span-5 flex flex-col items-center lg:items-end justify-center">
            <AnimatePresence mode="wait">
              <motion.div
                key={`stage-${currentSlide.id}`}
                initial={{ opacity: 0, scale: 0.92, y: 16 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: -12 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                onClick={handlePrimaryAction}
                className="relative w-full max-w-[360px] bg-[#181818]/90 backdrop-blur-md border border-white/[0.1] hover:border-red-500/40 rounded-3xl p-5 shadow-2xl shadow-black/60 cursor-pointer group transition-colors"
              >
                {/* Live Slide Timer Bar (Compositor scaleX) */}
                {!isPaused && slides.length > 1 && (
                  <div className="absolute top-0 inset-x-5 h-[2px] bg-white/10 overflow-hidden rounded-full">
                    <motion.div
                      key={`progress-${currentSlide.id}-${safeIndex}`}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 5.5, ease: 'linear' }}
                      style={{ transformOrigin: '100% 50%' }}
                      className="w-full h-full bg-[#DC2626]"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-xs font-bold text-red-400">
                    {validOffers.length > 0 ? 'عرض يومي مفعل' : 'ترشيح اليوم'}
                  </span>
                  {currentSlide.priceHighlight && (
                    <span className="text-[11px] font-bold text-white bg-[#991B1B] px-2.5 py-0.5 rounded-md tabular-nums">
                      {currentSlide.priceHighlight}
                    </span>
                  )}
                </div>

                {/* Gently Floating Dish Photography */}
                <motion.div
                  animate={{ y: [0, -7, 0] }}
                  transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
                  className="relative w-full aspect-[4/3] rounded-2xl bg-gradient-to-b from-[#121212] to-[#1D1D1D] border border-white/[0.06] flex items-center justify-center p-4 overflow-hidden"
                >
                  <img
                    src={currentSlide.spotlightImage}
                    alt={currentSlide.spotlightAlt}
                    loading="eager"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className={`w-full h-full select-none pointer-events-none transition-transform duration-300 group-hover:scale-105 ${
                      currentSlide.spotlightImage.includes('/categories/') ||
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
                      اضغط لعرض الأصناف والطلب المباشر
                    </p>
                  </div>
                  <span className="w-9 h-9 rounded-xl bg-[#991B1B] group-hover:bg-[#B91C1C] text-white flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:-translate-x-1">
                    <ArrowLeft className="w-4 h-4" />
                  </span>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
