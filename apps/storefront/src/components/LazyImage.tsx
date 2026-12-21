import React, { useState, useEffect, useRef } from 'react';

export interface LazyImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackSrc?: string;
  priority?: boolean;
  scale?: number;
  onLoad?: () => void;
}

const DEFAULT_FALLBACK = '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp';

function getIntelligentFallback(altText: string, fallback: string): string {
  if (fallback && fallback !== DEFAULT_FALLBACK && !fallback.startsWith('/dishes/')) {
    return fallback;
  }
  const alt = (altText || '').toLowerCase();
  if (alt.includes('كريب')) return '/assets/aistudio/Unknown-14_70521bd2.webp';
  if (alt.includes('شاورما')) return '/assets/aistudio/image_f667d057fabf_ac72f1ff.webp';
  if (alt.includes('بطاطس')) return '/assets/aistudio/image_8f0ae3c5a1af_ea552e88.webp';
  if (alt.includes('زنجر') || alt.includes('كرسبي') || alt.includes('كريسبي') || alt.includes('بروستد')) {
    return '/assets/aistudio/image_0c34e7411984_6f1359f7.webp';
  }
  if (alt.includes('سندوتش') || alt.includes('برجر') || alt.includes('فتيلة')) {
    return '/assets/aistudio/Unknown-24_58cf0b45.webp';
  }
  if (alt.includes('كباب') || alt.includes('كفتة') || alt.includes('مشوي') || alt.includes('طرب')) {
    return '/assets/aistudio/image_e53b0404640d_dd517d3b.webp';
  }
  if (alt.includes('فرخة') || alt.includes('فراخ') || alt.includes('ورك') || alt.includes('صدر')) {
    return '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp';
  }
  if (alt.includes('فتة')) return '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-4_7d3dc31c.webp';
  if (alt.includes('طاجن')) return '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food-9_bcff70d6.webp';
  if (alt.includes('مياه')) return '/dishes/drink_water.webp';
  if (alt.includes('كولا') || alt.includes('مشروب')) return '/dishes/drink_cola.webp';
  return fallback || DEFAULT_FALLBACK;
}

function sanitizeDishSrc(rawSrc: string, fallback: string, alt: string = ''): string {
  const safeFallback = getIntelligentFallback(alt, fallback);
  if (!rawSrc) return safeFallback;
  if (rawSrc.startsWith('/items/') || rawSrc.startsWith('/thumbs/')) {
    return safeFallback;
  }
  if (
    rawSrc.startsWith('/dishes/') &&
    rawSrc !== '/dishes/drink_cola.webp' &&
    rawSrc !== '/dishes/drink_water.webp'
  ) {
    return safeFallback;
  }
  if (rawSrc.endsWith('.png') && !rawSrc.startsWith('data:')) {
    return rawSrc.replace(/\.png$/, '.webp');
  }
  return rawSrc;
}

export const LazyImage: React.FC<LazyImageProps> = React.memo(
  ({
    src,
    alt,
    className = '',
    fallbackSrc = DEFAULT_FALLBACK,
    priority = false,
    scale = 1.0,
    onLoad,
  }) => {
    const safeInitialSrc = sanitizeDishSrc(src || fallbackSrc, fallbackSrc || DEFAULT_FALLBACK, alt);
    const [currentSrc, setCurrentSrc] = useState(safeInitialSrc);
    const [hasError, setHasError] = useState(false);
    const [isLoaded, setIsLoaded] = useState(false);
    const imgRef = useRef<HTMLImageElement>(null);

    useEffect(() => {
      const safe = sanitizeDishSrc(src || fallbackSrc, fallbackSrc || DEFAULT_FALLBACK, alt);
      setCurrentSrc(safe);
      setHasError(false);
      setIsLoaded(false);
    }, [src, fallbackSrc, alt]);

    useEffect(() => {
      if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
        setIsLoaded(true);
        if (onLoad) onLoad();
      }
    }, [currentSrc, onLoad]);

    const handleError = () => {
      if (!hasError) {
        setHasError(true);
        const nextFallback = getIntelligentFallback(alt, fallbackSrc);
        setCurrentSrc(nextFallback !== currentSrc ? nextFallback : DEFAULT_FALLBACK);
      } else if (currentSrc !== DEFAULT_FALLBACK) {
        setCurrentSrc(DEFAULT_FALLBACK);
      } else {
        setIsLoaded(true);
      }
    };

    const handleLoad = () => {
      setIsLoaded(true);
      if (onLoad) onLoad();
    };

    const isTransparentCutout =
      currentSrc.includes('/dishes/drink_') || currentSrc.startsWith('data:image/png');

    return (
      <div
        className={`relative w-full h-full flex items-center justify-center select-none overflow-hidden ${
          isTransparentCutout ? 'bg-transparent p-2' : 'rounded-xl bg-[#131419]'
        }`}
      >
        {!isLoaded && (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-l from-[#1A1B20] via-[#24262E] to-[#1A1B20] animate-pulse rounded-xl"
          />
        )}
        <img
          ref={imgRef}
          src={currentSrc}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={handleLoad}
          onError={handleError}
          style={{
            transform: scale !== 1.0 ? `scale(${scale})` : undefined,
          }}
          className={`w-full h-full object-center select-none pointer-events-none transition-all duration-300 ${
            isLoaded ? 'opacity-100' : 'opacity-0'
          } ${isTransparentCutout ? 'object-contain' : 'object-cover rounded-xl'} ${className}`}
        />
      </div>
    );
  }
);

export const FoodImage = LazyImage;
export const BlurUpImage = LazyImage;
export default LazyImage;
