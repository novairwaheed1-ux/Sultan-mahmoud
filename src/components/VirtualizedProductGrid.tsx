import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { Category, MenuItem, CartItem, Offer } from '../types';
import MenuCard from './MenuCard';
import { getEffectiveItemPricing } from '../utils/pricing';

interface VirtualizedProductGridProps {
  items: MenuItem[];
  categories: Category[];
  offers: Offer[];
  favoriteIds: Set<string>;
  onToggleFavorite: (itemId: string) => void;
  spinningItemId: string | null;
  onItemClick: (item: MenuItem, coords?: { x: number; y: number; size: number }) => void;
  onAddToCart: (
    item: CartItem,
    startX: number,
    startY: number,
    startSize?: number,
    customImg?: string
  ) => void;
  categoryKey: string;
}

const BATCH_SIZE = 16;

export const VirtualizedProductGrid: React.FC<VirtualizedProductGridProps> = React.memo(
  ({
    items,
    categories,
    offers,
    favoriteIds,
    onToggleFavorite,
    spinningItemId,
    onItemClick,
    onAddToCart,
    categoryKey,
  }) => {
    const [renderedCount, setRenderedCount] = useState(BATCH_SIZE);
    const sentinelRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      setRenderedCount(BATCH_SIZE);
    }, [categoryKey, items.length]);

    const loadMore = useCallback(() => {
      setRenderedCount((prev) => Math.min(prev + BATCH_SIZE, items.length));
    }, [items.length]);

    useEffect(() => {
      if (renderedCount >= items.length) return;

      const observer = new IntersectionObserver(
        (entries) => {
          if (entries[0].isIntersecting) {
            loadMore();
          }
        },
        { rootMargin: '300px' }
      );

      const currentSentinel = sentinelRef.current;
      if (currentSentinel) {
        observer.observe(currentSentinel);
      }

      return () => {
        if (currentSentinel) {
          observer.unobserve(currentSentinel);
        }
      };
    }, [renderedCount, items.length, loadMore]);

    const visibleItems = items.slice(0, renderedCount);

    return (
      <div className="w-full">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-5">
          {visibleItems.map((item, idx) => (
            <MenuCard
              key={`${categoryKey}-${item.id}`}
              item={item}
              index={idx}
              categories={categories}
              offers={offers}
              isFavorite={favoriteIds.has(item.id)}
              onToggleFavorite={onToggleFavorite}
              isSpinning={spinningItemId === item.id}
              onClick={(coords) => onItemClick(item, coords)}
              onAdd={(e) => {
                if (item.available === false) return;
                const cardEl =
                  (e.currentTarget.closest('.menu-card') as HTMLElement) ||
                  (e.currentTarget as HTMLElement);
                const imgEl = cardEl?.querySelector('img');
                const rect = imgEl
                  ? imgEl.getBoundingClientRect()
                  : e.currentTarget.getBoundingClientRect();
                const startX = rect.left + rect.width / 2;
                const startY = rect.top + rect.height / 2;
                const startSize = rect.width || 140;

                const firstSize = item.sizes[0];
                const basePrice = firstSize?.price || item.defaultPrice;
                const pricing = getEffectiveItemPricing(item, basePrice, categories, offers);

                const newItem: CartItem = {
                  id: `${item.id}-${firstSize?.id || 'default'}-${Date.now()}`,
                  menuItemId: item.id,
                  name: item.name,
                  image: item.image,
                  sizeId: firstSize?.id || 'default',
                  sizeName: firstSize?.name || 'قياسي',
                  price: pricing.finalPrice,
                  originalPrice: pricing.originalPrice,
                  discountPercent: pricing.discountPercent,
                  quantity: 1,
                  description: item.description,
                  category: item.category,
                };

                const currentImgSrc = imgEl?.src || item.image;
                onAddToCart(newItem, startX, startY, startSize, currentImgSrc);
              }}
            />
          ))}
        </div>

        {renderedCount < items.length && (
          <div ref={sentinelRef} className="h-10 w-full flex items-center justify-center my-4">
            <div className="w-6 h-6 rounded-full border-2 border-[#D92B2B] border-t-transparent animate-spin" />
          </div>
        )}
      </div>
    );
  }
);

export default VirtualizedProductGrid;
