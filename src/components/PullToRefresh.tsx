import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { RefreshCw, CheckCircle2, Sparkles } from 'lucide-react';

interface PullToRefreshProps {
  children: React.ReactNode;
  onRefresh: () => Promise<void>;
  threshold?: number;
}

export const PullToRefresh: React.FC<PullToRefreshProps> = ({
  children,
  onRefresh,
  threshold = 68,
}) => {
  const [pullY, setPullY] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const startYRef = useRef<number | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const pullYRef = useRef<number>(0);
  pullYRef.current = pullY;

  const handleTouchStart = useCallback((e: TouchEvent) => {
    if (window.scrollY <= 2 && !isRefreshing) {
      startYRef.current = e.touches[0].clientY;
      isDraggingRef.current = true;
    }
  }, [isRefreshing]);

  const handleTouchMove = useCallback((e: TouchEvent) => {
    if (!isDraggingRef.current || startYRef.current === null || isRefreshing) return;

    const currentY = e.touches[0].clientY;
    const diffY = currentY - startYRef.current;

    if (diffY > 0 && window.scrollY <= 2) {
      // Natural logarithmic pull resistance curve
      const resistance = Math.min(100, Math.pow(diffY, 0.82) * 1.8);
      setPullY(resistance);

      // Light haptic tick when reaching threshold
      if (resistance >= threshold && pullYRef.current < threshold) {
        if (typeof window !== 'undefined' && 'vibrate' in navigator) {
          try { navigator.vibrate(12); } catch {}
        }
      }

      if (e.cancelable) {
        // Prevent default browser rubber-banding
        e.preventDefault();
      }
    } else {
      setPullY(0);
    }
  }, [isRefreshing, threshold]);

  const handleTouchEnd = useCallback(async () => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    startYRef.current = null;

    if (pullYRef.current >= threshold && !isRefreshing) {
      setIsRefreshing(true);
      setPullY(56); // Hold at active refresh height

      try {
        await onRefresh();
        setIsSuccess(true);
        if (typeof window !== 'undefined' && 'vibrate' in navigator) {
          try { navigator.vibrate([10, 30, 15]); } catch {}
        }
      } catch (e) {
        console.warn('Pull-to-refresh sync failed:', e);
      } finally {
        setTimeout(() => {
          setIsRefreshing(false);
          setIsSuccess(false);
          setPullY(0);
        }, 650);
      }
    } else {
      setPullY(0);
    }
  }, [onRefresh, threshold, isRefreshing]);

  useEffect(() => {
    const target = document;
    target.addEventListener('touchstart', handleTouchStart, { passive: true });
    target.addEventListener('touchmove', handleTouchMove, { passive: false });
    target.addEventListener('touchend', handleTouchEnd);
    target.addEventListener('touchcancel', handleTouchEnd);

    return () => {
      target.removeEventListener('touchstart', handleTouchStart);
      target.removeEventListener('touchmove', handleTouchMove);
      target.removeEventListener('touchend', handleTouchEnd);
      target.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [handleTouchStart, handleTouchMove, handleTouchEnd]);

  // Mouse drag support for desktop preview
  const handleMouseDown = (e: React.MouseEvent) => {
    if (window.scrollY <= 2 && !isRefreshing) {
      startYRef.current = e.clientY;
      isDraggingRef.current = true;
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingRef.current || startYRef.current === null || isRefreshing) return;
    const diffY = e.clientY - startYRef.current;
    if (diffY > 0 && window.scrollY <= 2) {
      const resistance = Math.min(100, Math.pow(diffY, 0.82) * 1.8);
      setPullY(resistance);
    }
  };

  const handleMouseUp = () => {
    handleTouchEnd();
  };

  const isReadyToTrigger = pullY >= threshold;
  const progressRatio = Math.min(1, pullY / threshold);

  return (
    <div 
      className="relative w-full overflow-visible"
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* Pull Indicator Floating Header */}
      <AnimatePresence>
        {(pullY > 10 || isRefreshing) && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.9 }}
            animate={{ 
              opacity: 1, 
              y: pullY > 0 ? pullY * 0.45 : 12,
              scale: 1 
            }}
            exit={{ opacity: 0, y: -20, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            className="absolute top-0 left-0 right-0 z-40 flex items-center justify-center pointer-events-none"
            dir="rtl"
          >
            <div className={`px-4 py-2 rounded-full shadow-[0_8px_24px_rgba(11,25,44,0.18)] border flex items-center gap-2.5 transition-colors duration-200 backdrop-blur-md ${
              isSuccess 
                ? 'bg-emerald-600 text-white border-emerald-500'
                : isRefreshing 
                ? 'bg-[#0B192C] text-white border-slate-700/60'
                : isReadyToTrigger
                ? 'bg-[#1E3E62] text-amber-300 border-amber-400/40 scale-105'
                : 'bg-white/95 text-[#0B192C] border-slate-200'
            }`}>
              {isSuccess ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-white shrink-0 animate-bounce" />
                  <span className="text-xs font-black tracking-tight">تم تحديث المنيو لحظياً ✨</span>
                </>
              ) : isRefreshing ? (
                <>
                  <RefreshCw className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
                  <span className="text-xs font-black tracking-tight">جاري المزامنة مع Firebase...</span>
                </>
              ) : (
                <>
                  <div 
                    className="w-4 h-4 shrink-0 transition-transform duration-150"
                    style={{ transform: `rotate(${progressRatio * 180}deg)` }}
                  >
                    <RefreshCw className={`w-4 h-4 ${isReadyToTrigger ? 'text-amber-400' : 'text-slate-500'}`} />
                  </div>
                  <span className="text-xs font-black tracking-tight">
                    {isReadyToTrigger ? 'اترك لتحديث المنيو فورياً ✨' : 'اسحب لأسفل للتحديث...'}
                  </span>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Grid Content with Smooth Transform during Pull */}
      <div 
        style={{
          transform: pullY > 0 ? `translate3d(0, ${pullY * 0.45}px, 0)` : undefined,
          transition: isDraggingRef.current ? 'none' : 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className="w-full will-change-transform"
      >
        {children}
      </div>
    </div>
  );
};

export default PullToRefresh;
