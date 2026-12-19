import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Heart, Store, Clock, Plus, Trash2, ArrowLeft } from 'lucide-react';
import type { Category, MenuItem, Offer, SiteSettings } from '../types';
import { getEffectiveItemPricing } from '../utils/pricing';
import { LazyImage } from './LazyImage';

interface FavoritesAndPickupSectionProps {
  favoriteItems: MenuItem[];
  categories: Category[];
  offers: Offer[];
  settings: SiteSettings;
  onToggleFavorite: (itemId: string) => void;
  onSelectDish: (item: MenuItem) => void;
  onQuickAddFavorite: (item: MenuItem) => void;
  onStartPickupOrder: () => void;
}

export default function FavoritesAndPickupSection({
  favoriteItems,
  categories,
  offers,
  settings,
  onToggleFavorite,
  onSelectDish,
  onQuickAddFavorite,
  onStartPickupOrder,
}: FavoritesAndPickupSectionProps) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      id="favorites-pickup-section"
      className="w-full bg-[#111113] py-8 border-b border-white/[0.06]"
      dir="rtl"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Card 1: User Favorites */}
          <motion.div
            initial={{ opacity: 0, x: 16 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 'some' }}
            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
            className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-5 sm:p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/[0.06]">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#D92B2B]/15 border border-red-500/35 flex items-center justify-center text-red-400">
                    <Heart className="w-4.5 h-4.5 fill-[#D92B2B] text-[#D92B2B]" />
                  </div>
                  <div>
                    <h2
                      className="text-lg font-bold text-white"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      أطباقك المفضلة
                    </h2>
                    <p className="text-xs text-[#BDBDBD]">
                      أضف أطباقك المختارة مباشرة إلى السلة بنقرة واحدة
                    </p>
                  </div>
                </div>
                <span className="text-xs font-bold text-[#BDBDBD] tabular-nums">
                  {favoriteItems.length} صنف
                </span>
              </div>

              {favoriteItems.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <p className="text-sm font-medium text-[#BDBDBD]">
                    لم تضف أطباقاً إلى المفضلة بعد.
                  </p>
                  <p className="text-xs text-[#8C8C8C]">
                    اضغط على أيقونة القلب في أي وجبة لحفظها هنا لسهولة الطلب لاحقاً.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 max-h-[260px] overflow-y-auto no-scrollbar">
                  <AnimatePresence mode="popLayout">
                    {favoriteItems.map((item) => {
                      const pricing = getEffectiveItemPricing(
                        item,
                        item.defaultPrice,
                        categories,
                        offers
                      );
                      const unavailable = item.available === false;

                      return (
                        <motion.div
                          key={item.id}
                          layout
                          initial={{ opacity: 0, scale: 0.94 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.9 }}
                          whileHover={{ y: -2 }}
                          transition={{ duration: 0.2 }}
                          className="bg-[#23252C] hover:bg-[#2A2D36] border border-white/[0.08] rounded-xl p-2.5 flex items-center gap-3 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => onSelectDish(item)}
                            className="w-14 h-14 rounded-lg bg-[radial-gradient(circle_at_center,_#252730_0%,_#17181D_75%,_#131419_100%)] shrink-0 p-1 flex items-center justify-center cursor-pointer"
                          >
                            <LazyImage
                              src={item.image}
                              alt={item.name}
                              className="w-full h-full object-contain"
                            />
                          </button>

                          <div className="flex-1 min-w-0 text-right">
                            <button
                              type="button"
                              onClick={() => onSelectDish(item)}
                              className="block text-xs sm:text-sm font-bold text-white truncate hover:text-red-300 transition-colors cursor-pointer text-right w-full"
                            >
                              {item.name}
                            </button>
                            <div className="flex items-baseline gap-1.5 mt-0.5 tabular-nums">
                              <span className="text-xs font-bold text-red-400">
                                {pricing.finalPrice} ج.م
                              </span>
                              {pricing.discountPercent > 0 && (
                                <span className="text-[11px] text-[#8C8C8C] line-through">
                                  {pricing.originalPrice}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.88 }}
                              disabled={unavailable}
                              onClick={() => onQuickAddFavorite(item)}
                              aria-label={`إضافة ${item.name} للسلة`}
                              className="w-8 h-8 rounded-lg bg-[#D92B2B] hover:bg-[#EF4444] disabled:opacity-40 text-white flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                            </motion.button>
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.88 }}
                              onClick={() => onToggleFavorite(item.id)}
                              aria-label={`إزالة ${item.name} من المفضلة`}
                              className="w-8 h-8 rounded-lg bg-[#16171B] hover:bg-[#2C2E36] text-[#BDBDBD] hover:text-red-300 flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </motion.button>
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              )}
            </div>
          </motion.div>

          {/* Card 2: Restaurant Pickup */}
          <motion.div
            initial={{ opacity: 0, x: -16 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 'some' }}
            whileHover={{ y: -3 }}
            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
            className="bg-gradient-to-br from-[#221215] via-[#1B1C20] to-[#16171B] border border-[#D92B2B]/30 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5 relative overflow-hidden group"
          >
            <motion.div
              aria-hidden="true"
              animate={{ scale: [0.95, 1.12, 0.95], opacity: [0.35, 0.6, 0.35] }}
              transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute -left-12 -bottom-12 w-48 h-48 rounded-full bg-[#D92B2B]/15 blur-2xl pointer-events-none"
            />

            <div className="relative z-10 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <motion.div
                    animate={{ y: [0, -3, 0] }}
                    transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                    className="w-10 h-10 rounded-xl bg-[#D92B2B] text-white flex items-center justify-center shadow-lg shadow-red-950/40"
                  >
                    <Store className="w-5 h-5" />
                  </motion.div>
                  <span className="text-xs font-bold text-red-400">
                    الاستلام من الفرع بدون رسوم توصيل
                  </span>
                </div>

                <span className="text-[11px] font-semibold text-[#E5E5E5] bg-white/[0.06] border border-white/10 px-2.5 py-1 rounded-lg flex items-center gap-1.5 whitespace-nowrap">
                  <Clock className="w-3.5 h-3.5 text-red-400" />
                  {settings.pickupTimeEstimate}
                </span>
              </div>

              <h2
                className="text-xl sm:text-2xl font-bold text-white leading-snug"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {settings.pickupTitle}
              </h2>

              <p className="text-sm text-[#BDBDBD] leading-relaxed">
                {settings.pickupDescription}
              </p>

              <p className="text-xs text-[#9E9E9E]">
                العنوان: {settings.address} · هاتف: {settings.contactPhone}
              </p>
            </div>

            <div className="relative z-10 flex flex-wrap items-center gap-3">
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                onClick={onStartPickupOrder}
                className="h-11 px-6 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-white font-bold text-sm flex items-center gap-2 shadow-lg shadow-red-950/35 transition-colors cursor-pointer"
              >
                <span>اطلب للاستلام من المطعم</span>
                <ArrowLeft className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-1" />
              </motion.button>
            </div>
          </motion.div>
        </div>
      </div>
    </motion.section>
  );
}
