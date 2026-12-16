import React, { useState } from 'react';
import { motion, AnimatePresence, useScroll, useSpring } from 'motion/react';
import {
  Search,
  Heart,
  ShoppingBag,
  User,
  Menu,
  X,
  UtensilsCrossed,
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
      className="sticky top-0 z-[120] w-full bg-[#101010]/92 backdrop-blur-md border-b border-white/[0.08]"
      dir="rtl"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-3">
        {/* Right: Brand Identity */}
        <div className="flex items-center gap-3 min-w-0">
          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => onScrollToSection('hero-section')}
            className="flex items-center gap-2.5 text-right cursor-pointer group shrink-0"
          >
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#991B1B] to-[#450A0A] border border-red-500/30 flex items-center justify-center shadow-lg shadow-red-950/40 shrink-0 transition-transform duration-200 group-hover:rotate-3">
              <UtensilsCrossed className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <span
                className="block text-base sm:text-lg font-bold text-white leading-tight whitespace-nowrap"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                السلطان محمود
              </span>
              <span className="block text-[11px] text-[#BDBDBD] font-medium leading-none mt-0.5 whitespace-nowrap">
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
                className="absolute bottom-0 inset-x-0 h-[2px] bg-[#DC2626] scale-x-0 group-hover:scale-x-100 transition-transform duration-200 origin-center rounded-full"
              />
            </button>
          ))}

          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={onOpenMenuSection}
            className="px-4 py-2 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            عرض المنيو
          </motion.button>

          {isAdminUser && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={onNavigateAdmin}
              className="px-3 py-1.5 rounded-lg bg-[#202020] hover:bg-[#2A2A2A] border border-red-500/40 text-red-300 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
            className="w-9 h-9 rounded-lg bg-[#181818] hover:bg-[#252525] border border-white/[0.08] text-[#BDBDBD] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.92 }}
            onClick={onOpenFavorites}
            aria-label="المفضلة"
            className="relative w-9 h-9 rounded-lg bg-[#181818] hover:bg-[#252525] border border-white/[0.08] text-[#BDBDBD] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <Heart className={`w-4 h-4 ${favoritesCount > 0 ? 'text-red-500 fill-red-500' : ''}`} />
            {favoritesCount > 0 && (
              <span className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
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
            className="relative w-9 h-9 rounded-lg bg-[#181818] hover:bg-[#252525] border border-white/[0.08] text-[#BDBDBD] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            title="متابعة الأوردر"
          >
            <ClipboardCheck className="w-4 h-4" />
            {hasActiveOrder && (
              <span className="absolute -top-1 -left-1 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-[#101010]" />
            )}
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.94 }}
            onClick={onOpenCart}
            aria-label="سلة الطلبات"
            className={`relative h-9 px-2.5 sm:px-3 rounded-lg bg-[#202020] hover:bg-[#2B2B2B] border border-white/10 text-white flex items-center gap-1.5 transition-all cursor-pointer cart-icon-target ${
              isCartVibrating ? 'scale-105 ring-2 ring-red-500/50' : ''
            }`}
          >
            <ShoppingBag className="w-4 h-4 text-red-400" />
            <span className="hidden sm:inline text-xs font-semibold whitespace-nowrap">السلة</span>
            {cartCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {cartCount}
              </span>
            )}
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.94 }}
            onClick={onOpenLogin}
            className="h-9 px-2.5 sm:px-3 rounded-lg bg-[#181818] hover:bg-[#252525] border border-white/[0.08] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
            className="lg:hidden w-9 h-9 rounded-lg bg-[#181818] hover:bg-[#252525] border border-white/[0.08] text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Scroll Reading Progress Indicator */}
      <motion.div
        aria-hidden="true"
        style={{ scaleX, transformOrigin: '100% 50%' }}
        className="h-[2px] w-full bg-gradient-to-l from-[#DC2626] via-[#EF4444] to-[#991B1B]"
      />

      {/* Animated Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="lg:hidden bg-[#141414] border-t border-white/[0.08] px-4 py-4 space-y-2"
          >
            <div className="grid grid-cols-2 gap-2">
              {navLinks.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleLinkClick(link.id)}
                  className="px-3 py-2.5 rounded-lg bg-[#1E1E1E] hover:bg-[#282828] text-sm font-medium text-white text-right cursor-pointer"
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
                className="flex-1 py-2.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-bold text-center cursor-pointer"
              >
                عرض الأقسام والمنيو
              </button>

              {isAdminUser && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigateAdmin();
                  }}
                  className="px-3 py-2.5 rounded-lg bg-[#202020] border border-red-500/40 text-red-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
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
