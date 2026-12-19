import React, { useState } from 'react';
import { motion, AnimatePresence, useScroll, useSpring } from 'motion/react';
import {
  Search,
  Heart,
  ShoppingBag,
  User,
  Menu,
  X,
  ShieldCheck,
  ClipboardCheck,
} from 'lucide-react';
import type { UserProfile } from './LoginModal';
import { ADMIN_EMAIL } from '../data/storeDefaults';

interface HeaderProps {
  cartCount: number;
  favoritesCount: number;
  hasActiveOrder: boolean;
  isCartVibrating?: boolean;
  currentUser: UserProfile | null;
  onOpenMenuSection: () => void;
  onOpenSearch: () => void;
  onOpenFavorites: () => void;
  onOpenCart: () => void;
  onOpenTracking: () => void;
  onOpenLogin: () => void;
  onNavigateAdmin: () => void;
  onScrollToSection: (sectionId: string) => void;
}

const OFFICIAL_LOGO_URL =
  '/assets/aistudio/932873399_122260757570286646_1428221399778995486_n_8b8fc586.jpg';

export default function Header({
  cartCount,
  favoritesCount,
  hasActiveOrder,
  isCartVibrating = false,
  currentUser,
  onOpenMenuSection,
  onOpenSearch,
  onOpenFavorites,
  onOpenCart,
  onOpenTracking,
  onOpenLogin,
  onNavigateAdmin,
  onScrollToSection,
}: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    restDelta: 0.001,
  });

  const isAdminUser = Boolean(
    currentUser?.isLoggedIn &&
      currentUser?.email &&
      currentUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  const navLinks = [
    { id: 'hero-section', label: 'الرئيسية' },
    { id: 'categories-section', label: 'الأقسام' },
    { id: 'offers-section', label: 'العروض' },
    { id: 'contact-section', label: 'تواصل معنا' },
  ];

  const handleLinkClick = (id: string) => {
    setMobileMenuOpen(false);
    onScrollToSection(id);
  };

  return (
    <header
      className="sticky top-0 z-[120] w-full bg-[#111113]/94 backdrop-blur-md border-b border-white/[0.08]"
      dir="rtl"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-3">
        {/* Right: Official Restaurant Logo & Brand Identity */}
        <div className="flex items-center gap-3 min-w-0">
          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => onScrollToSection('hero-section')}
            className="flex items-center gap-2.5 text-right cursor-pointer group shrink-0"
          >
            <img
              src={OFFICIAL_LOGO_URL}
              alt="شعار مطعم السلطان محمود السوري"
              className="w-10 h-10 rounded-xl object-cover border border-[#D92B2B]/55 shadow-lg shadow-black/50 shrink-0 transition-transform duration-200 group-hover:scale-105"
            />
            <div className="min-w-0">
              <span
                className="block text-base sm:text-lg font-bold text-white leading-tight whitespace-nowrap"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                السلطان محمود
              </span>
              <span className="block text-[11px] text-red-400/90 font-medium leading-none mt-0.5 whitespace-nowrap">
                للمأكولات السورية
              </span>
            </div>
          </motion.button>
        </div>

        {/* Center: Desktop Nav Links */}
        <nav className="hidden lg:flex items-center gap-6">
          {navLinks.map((link) => (
            <button
              key={link.id}
              type="button"
              onClick={() => handleLinkClick(link.id)}
              className="relative py-1 text-sm font-medium text-[#BDBDBD] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer group"
            >
              <span>{link.label}</span>
              <span
                aria-hidden="true"
                className="absolute bottom-0 inset-x-0 h-[2px] bg-[#D92B2B] scale-x-0 group-hover:scale-x-100 transition-transform duration-200 origin-center rounded-full"
              />
            </button>
          ))}

          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={onOpenMenuSection}
            className="px-4 py-2 rounded-lg bg-[#D92B2B] hover:bg-[#EF4444] text-white text-xs font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-md shadow-red-950/35"
          >
            تصفح الأقسام
          </motion.button>

          {isAdminUser && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={onNavigateAdmin}
              className="px-3 py-1.5 rounded-lg bg-[#23252C] hover:bg-[#2C2E36] border border-[#D92B2B]/45 text-red-300 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-red-400" />
              <span>لوحة التحكم</span>
            </motion.button>
          )}
        </nav>

        {/* Left: Action Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <motion.button
            type="button"
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.92 }}
            onClick={onOpenSearch}
            aria-label="بحث في المنيو"
            className="w-9 h-9 rounded-lg bg-[#1B1C20] hover:bg-[#23252C] border border-white/[0.08] text-[#BDBDBD] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.92 }}
            onClick={onOpenFavorites}
            aria-label="المفضلة"
            className="relative w-9 h-9 rounded-lg bg-[#1B1C20] hover:bg-[#23252C] border border-white/[0.08] text-[#BDBDBD] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <Heart className={`w-4 h-4 ${favoritesCount > 0 ? 'text-[#D92B2B] fill-[#D92B2B]' : ''}`} />
            {favoritesCount > 0 && (
              <span className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D92B2B] text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                {favoritesCount}
              </span>
            )}
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.92 }}
            onClick={onOpenTracking}
            aria-label="متابعة الطلب"
            className="relative w-9 h-9 rounded-lg bg-[#1B1C20] hover:bg-[#23252C] border border-white/[0.08] text-[#BDBDBD] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            title="متابعة الأوردر"
          >
            <ClipboardCheck className="w-4 h-4" />
            {hasActiveOrder && (
              <span className="absolute -top-1 -left-1 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-[#111113]" />
            )}
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.94 }}
            onClick={onOpenCart}
            aria-label="سلة الطلبات"
            className={`relative h-9 px-2.5 sm:px-3 rounded-lg bg-[#23252C] hover:bg-[#2C2E36] border border-white/10 text-white flex items-center gap-1.5 transition-all cursor-pointer cart-icon-target ${
              isCartVibrating ? 'scale-105 ring-2 ring-[#D92B2B]/65' : ''
            }`}
          >
            <ShoppingBag className="w-4 h-4 text-red-400" />
            <span className="hidden sm:inline text-xs font-semibold whitespace-nowrap">السلة</span>
            {cartCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#D92B2B] text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                {cartCount}
              </span>
            )}
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.94 }}
            onClick={onOpenLogin}
            className="h-9 px-2.5 sm:px-3 rounded-lg bg-[#1B1C20] hover:bg-[#23252C] border border-white/[0.08] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title={currentUser?.isLoggedIn ? currentUser.name : 'تسجيل الدخول بحساب Google'}
          >
            {currentUser?.isLoggedIn && currentUser.avatar ? (
              <img
                src={currentUser.avatar}
                alt={currentUser.name}
                referrerPolicy="no-referrer"
                className="w-5 h-5 rounded-full object-cover"
              />
            ) : (
              <User className="w-4 h-4 text-[#BDBDBD]" />
            )}
            <span className="hidden md:inline max-w-[96px] truncate">
              {currentUser?.isLoggedIn ? currentUser.name : 'دخول'}
            </span>
          </motion.button>

          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
            className="lg:hidden w-9 h-9 rounded-lg bg-[#1B1C20] hover:bg-[#23252C] border border-white/[0.08] text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Scroll Reading Progress Indicator (Crimson Accent) */}
      <motion.div
        aria-hidden="true"
        style={{ scaleX, transformOrigin: '100% 50%' }}
        className="h-[2px] w-full bg-gradient-to-l from-red-400 via-[#D92B2B] to-red-800"
      />

      {/* Animated Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="lg:hidden bg-[#16171B] border-t border-white/[0.08] px-4 py-4 space-y-2"
          >
            <div className="grid grid-cols-2 gap-2">
              {navLinks.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleLinkClick(link.id)}
                  className="px-3 py-2.5 rounded-lg bg-[#1B1C20] hover:bg-[#23252C] text-sm font-medium text-white text-right cursor-pointer"
                >
                  {link.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenMenuSection();
                }}
                className="flex-1 py-2.5 rounded-lg bg-[#D92B2B] hover:bg-[#EF4444] text-white text-xs font-extrabold text-center cursor-pointer"
              >
                عرض الأقسام والأطباق
              </button>

              {isAdminUser && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigateAdmin();
                  }}
                  className="px-3 py-2.5 rounded-lg bg-[#23252C] border border-[#D92B2B]/45 text-red-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4 text-red-400" />
                  <span>الإدارة</span>
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
