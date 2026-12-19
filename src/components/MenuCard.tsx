import React, { memo } from 'react';
import { motion } from 'motion/react';
import { Plus, Heart } from 'lucide-react';
import type { Category, MenuItem, Offer } from '../types';
import { LazyImage } from './LazyImage';
import { getEffectiveItemPricing } from '../utils/pricing';

export interface MenuCardProps {
  key?: React.Key;
  item: MenuItem;
  index?: number;
  categories: Category[];
  offers: Offer[];
  isFavorite?: boolean;
  onToggleFavorite?: (itemId: string) => void;
  onClick: (coords?: { x: number; y: number; size: number }) => void;
  onAdd: (e: React.MouseEvent<HTMLButtonElement>) => void;
  isSpinning?: boolean;
}

const CATEGORY_FALLBACKS: Record<string, string> = {
  'grilled-chicken': '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp',
  broasted: '/assets/aistudio/image_0c34e7411984_6f1359f7.webp',
  'shawarma-meals': '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-2_12c6af07.webp',
  'shawarma-sandwiches': '/assets/aistudio/image_f667d057fabf_ac72f1ff.webp',
  fatta: '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-4_7d3dc31c.webp',
  'shawarma-weight': '/assets/aistudio/image_0f3b9f5779c9_ec5a762d.webp',
  'western-sandwiches': '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-7_b082290f.webp',
  'western-meals': '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-6_726dbe61.webp',
  grill: '/assets/aistudio/image_e53b0404640d_dd517d3b.webp',
  crepe: '/assets/aistudio/Unknown-14_70521bd2.webp',
  fateela: '/assets/aistudio/Unknown-24_58cf0b45.webp',
  appetizers: '/assets/aistudio/image_8f1c97db7d36_e6e678c8.webp',
  drinks: '/dishes/drinks_category.webp',
};

const MenuCardComponent: React.FC<MenuCardProps> = ({
  item,
  index = 0,
  categories,
  offers,
  isFavorite = false,
  onToggleFavorite,
  onClick,
  onAdd,
  isSpinning = false,
}) => {
  const pricing = getEffectiveItemPricing(item, item.defaultPrice, categories, offers);
  const isUnavailable = item.available === false;
  const fallback =
    CATEGORY_FALLBACKS[item.category] ||
    '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp';

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const imgEl = e.currentTarget.querySelector('img');
    if (imgEl) {
      const rect = imgEl.getBoundingClientRect();
      onClick({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        size: rect.width || 140,
      });
    } else {
      onClick();
    }
  };

  return (
    <motion.div
      initial={index < 12 ? { opacity: 0, y: 18, scale: 0.97 } : false}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 'some' }}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.985 }}
      transition={{
        duration: 0.25,
        delay: index < 12 ? Math.min(index, 8) * 0.02 : 0,
        ease: [0.16, 1, 0.3, 1],
      }}
      onClick={handleClick}
      className="menu-card menu-card-wrapper w-full select-none cursor-pointer group will-change-transform"
      dir="rtl"
    >
      <div className="relative h-full bg-[#1B1C20] group-hover:bg-[#23252C] transition-colors duration-200 ease-out rounded-2xl border border-white/[0.08] group-hover:border-red-500/35 shadow-lg shadow-black/35 p-2.5 sm:p-4 flex flex-col justify-between overflow-hidden">
        {/* Top Row: Discount Badge + Favorite Button + Food Showcase */}
        <div
          className="relative w-full aspect-[4/3] rounded-xl bg-[radial-gradient(circle_at_center,_#252730_0%,_#17181D_75%,_#131419_100%)] border border-white/[0.05] flex items-center justify-center overflow-hidden p-0"
        >
          {pricing.discountPercent > 0 && !isUnavailable && (
            <span className="absolute top-2 right-2 z-20 bg-[#D92B2B] text-white text-[10px] font-extrabold px-2 py-0.5 rounded-md shadow tabular-nums">
              -{pricing.discountPercent}%
            </span>
          )}

          {isUnavailable && (
            <span className="absolute top-2 right-2 z-20 bg-neutral-800/95 border border-white/15 text-[#D4D4D4] text-[10px] font-bold px-2 py-0.5 rounded-md">
              غير متوفر حالياً
            </span>
          )}

          {onToggleFavorite && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.82 }}
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(item.id);
              }}
              aria-label={isFavorite ? `إزالة ${item.name} من المفضلة` : `إضافة ${item.name} للمفضلة`}
              className="absolute top-1.5 left-1.5 z-20 w-9 h-9 sm:w-8 sm:h-8 rounded-lg bg-[#111113]/80 hover:bg-[#111113] border border-white/10 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Heart
                className={`w-4 h-4 transition-colors ${
                  isFavorite ? 'text-[#D92B2B] fill-[#D92B2B]' : 'text-[#BDBDBD] hover:text-white'
                }`}
              />
            </motion.button>
          )}

          <div
            className={`w-full h-full flex items-center justify-center group-hover:scale-[1.03] transition-transform duration-300 ease-out ${
              isSpinning ? 'animate-spin' : ''
            } ${isUnavailable ? 'opacity-45 grayscale' : ''}`}
          >
            <LazyImage
              src={item.image}
              alt={item.name}
              fallbackSrc={fallback}
              priority={index < 4}
              className="w-full h-full select-none pointer-events-none"
            />
          </div>
        </div>

        {/* Straight thin crimson line directly below the product image */}
        <div
          aria-hidden="true"
          className="w-20 sm:w-28 h-[2px] bg-[#D92B2B] rounded-full mx-auto mt-2 mb-1 scale-x-0 opacity-0 group-hover:scale-x-100 group-hover:opacity-100 transition-all duration-200 ease-out origin-center"
        />

        {/* Title and Description */}
        <div className="w-full text-right my-1 flex-1">
          <h3 className="font-bold text-white text-[13px] sm:text-[15px] line-clamp-1 leading-snug group-hover:text-red-300 transition-colors">
            {item.name}
          </h3>
          <p className="text-[11px] sm:text-xs text-[#BDBDBD] line-clamp-2 font-normal mt-0.5 sm:mt-1 leading-relaxed">
            {item.description}
          </p>
        </div>

        {/* Price & Add to Cart Button */}
        <div className="w-full flex items-center justify-between pt-2.5 sm:pt-3 border-t border-white/[0.08] mt-1.5 sm:mt-2">
          <div className="flex flex-col text-right tabular-nums">
            <div className="flex items-baseline gap-1">
              <span className="text-base sm:text-xl font-bold text-white tracking-tight">
                {pricing.finalPrice}
              </span>
              <span className="text-[11px] sm:text-xs text-[#BDBDBD] font-semibold">ج.م</span>
            </div>
            {pricing.discountPercent > 0 && (
              <span className="text-[10.5px] sm:text-[11px] text-[#8C8C8C] line-through -mt-0.5 font-medium">
                {pricing.originalPrice} ج.م
              </span>
            )}
          </div>

          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.92 }}
            disabled={isUnavailable}
            onClick={(e) => {
              e.stopPropagation();
              if (!isUnavailable) onAdd(e);
            }}
            aria-label={`إضافة ${item.name} إلى السلة`}
            className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] disabled:bg-neutral-800 disabled:text-neutral-500 disabled:cursor-not-allowed text-white font-bold flex items-center justify-center shadow-md shadow-red-950/35 transition-colors cursor-pointer"
          >
            <Plus className="w-5 h-5 stroke-[2.5]" />
          </motion.button>
        </div>
      </div>
    </motion.div>
  );
};

export default memo(MenuCardComponent, (prevProps, nextProps) => {
  return (
    prevProps.item.id === nextProps.item.id &&
    prevProps.item.image === nextProps.item.image &&
    prevProps.item.defaultPrice === nextProps.item.defaultPrice &&
    prevProps.item.discountPercent === nextProps.item.discountPercent &&
    prevProps.item.available === nextProps.item.available &&
    prevProps.isFavorite === nextProps.isFavorite &&
    prevProps.isSpinning === nextProps.isSpinning &&
    prevProps.index === nextProps.index &&
    prevProps.offers === nextProps.offers &&
    prevProps.categories === nextProps.categories
  );
});
