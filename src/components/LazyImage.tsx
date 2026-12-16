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

const DEFAULT_FALLBACK = '/dishes/grill_chicken.webp';

function getIntelligentFallback(altText: string, fallback: string): string {
  if (fallback && fallback !== DEFAULT_FALLBACK && fallback !== '/dishes/pepperoni_classico.webp') {
    return fallback;
  }
  const alt = (altText || '').toLowerCase();
  if (alt.includes('كريب')) return '/dishes/crepe_strips.webp';
  if (alt.includes('شاورما')) return '/dishes/sand_shawarma.webp';
  if (alt.includes('بطاطس')) return '/dishes/sand_fries.webp';
  if (alt.includes('زنجر') || alt.includes('كرسبي') || alt.includes('كريسبي') || alt.includes('بروستد')) {
    return '/dishes/meal_crispy.webp';
  }
  if (alt.includes('سندوتش') || alt.includes('برجر') || alt.includes('فتيلة')) {
    return '/dishes/sand_burger.webp';
  }
  if (alt.includes('كباب') || alt.includes('كفتة') || alt.includes('مشوي') || alt.includes('طرب')) return '/dishes/grill_mix.webp';
  if (alt.includes('فرخة') || alt.includes('فراخ') || alt.includes('ورك') || alt.includes('صدر')) return '/dishes/grill_chicken.webp';
  if (alt.includes('فتة')) return '/dishes/dish_fatta.webp';
  if (alt.includes('طاجن')) return '/dishes/dish_tagine.webp';
  if (alt.includes('مياه')) return '/dishes/drink_water.webp';
  if (alt.includes('كولا') || alt.includes('مشروب')) return '/dishes/drink_cola.webp';
  return fallback || DEFAULT_FALLBACK;
}

function sanitizeDishSrc(rawSrc: string, fallback: string, alt: string = ''): string {
  const safeFallback = getIntelligentFallback(alt, fallback);
  if (!rawSrc) return safeFallback;
  // Strictly prevent any table / square / camera .jpg or /items/ URLs
  if (rawSrc.startsWith('/items/') || rawSrc.startsWith('/thumbs/') || rawSrc.endsWith('.jpg') || rawSrc.endsWith('.jpeg')) {
    return safeFallback;
  }
  // Automatically prefer ultra-fast, lightweight 25KB transparent .webp
  if (rawSrc.endsWith('.png')) {
    return rawSrc.replace(/\.png$/, '.webp');
  }
  return rawSrc;
}

export const LazyImage: React.FC<LazyImageProps> = React.memo(({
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
  const [isLoaded, setIsLoaded] = useState(true);
  const imgRef = useRef<HTMLImageElement>(null);

  // Sync src changes
  useEffect(() => {
    const safe = sanitizeDishSrc(src || fallbackSrc, fallbackSrc || DEFAULT_FALLBACK, alt);
    setCurrentSrc(safe);
    setHasError(false);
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
    }
  };

  const handleLoad = () => {
    setIsLoaded(true);
    if (onLoad) onLoad();
  };

  return (
    <div
      className="relative w-full h-full aspect-square rounded-full flex items-center justify-center bg-transparent select-none overflow-visible"
      style={{
        aspectRatio: '1 / 1',
      }}
    >
      {/* 
        100% Transparent Circular Food Presentation:
        Zero background, zero square box, natural circular float with soft shadow.
      */}
      <img
        ref={imgRef}
        src={currentSrc}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={handleLoad}
        onError={handleError}
        style={{
          aspectRatio: '1 / 1',
          objectFit: 'contain',
          objectPosition: 'center',
          width: '100%',
          height: '100%',
          transform: scale !== 1.0 ? `scale(${scale})` : undefined,
        }}
        className={`w-full h-full aspect-square object-contain object-center rounded-full select-none pointer-events-none bg-transparent transition-transform duration-200 ${className}`}
      />
    </div>
  );
});

export const FoodImage = LazyImage;
export const BlurUpImage = LazyImage;
export default LazyImage;

