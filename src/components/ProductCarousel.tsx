import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';
import ProductCard from './ProductCard';
import { useLanguage } from '../contexts/LanguageContext';

interface ProductCarouselProps {
  title: string;
  subtitle?: string;
  products: any[];
  viewAllLink?: string;
  viewAllLabel?: string;
  sectionIcon?: React.ReactNode;
  loading?: boolean;
  emptyLabel?: string;
  headerBannerUrl?: string;
  accentColor?: string;
}

export default function ProductCarousel({
  title,
  subtitle,
  products,
  viewAllLink = '/shop',
  viewAllLabel,
  sectionIcon,
  loading = false,
  emptyLabel,
  headerBannerUrl,
  accentColor = '#00F0FF',
}: ProductCarouselProps) {
  const { isRTL, t, language } = useLanguage();
  const isAr = language === 'ar';
  const trackRef = useRef<HTMLDivElement>(null);

  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);
  const [bannerError, setBannerError] = useState(false);

  useEffect(() => {
    setBannerError(false);
  }, [headerBannerUrl]);

  const updateScrollButtons = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 4) {
      setCanScrollPrev(false);
      setCanScrollNext(false);
      return;
    }
    const scrolled = Math.abs(el.scrollLeft);
    setCanScrollPrev(scrolled > 6);
    setCanScrollNext(scrolled < maxScroll - 6);
  }, []);

  useEffect(() => {
    updateScrollButtons();
    const timer = setTimeout(updateScrollButtons, 150);
    window.addEventListener('resize', updateScrollButtons);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', updateScrollButtons);
    };
  }, [products.length, loading, isRTL, updateScrollButtons]);

  const handleScroll = (direction: 'prev' | 'next') => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(el.clientWidth * 0.78, 260);
    // In LTR scrolling right (next) is +step; in RTL scrolling forward toward end is -step.
    const delta =
      direction === 'next' ? (isRTL ? -step : step) : isRTL ? step : -step;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  if (!loading && (!products || products.length === 0) && !emptyLabel) {
    return null;
  }

  return (
    <section className="space-y-4 sm:space-y-5">
      {/* Optional Dynamic Section Banner Header */}
      {headerBannerUrl && !bannerError && (
        <div className="relative h-28 sm:h-40 md:h-48 w-full rounded-2xl overflow-hidden border border-white/10 bg-[#121316]">
          <img
            src={headerBannerUrl}
            alt={title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setBannerError(true)}
            className="w-full h-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#0B0B0F] via-[#0B0B0F]/45 to-transparent"
          />
        </div>
      )}

      {/* Shelf Header with Navigation Controls & View All */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2.5">
            {sectionIcon && (
              <span
                className="inline-flex items-center justify-center shrink-0"
                style={{ color: accentColor }}
              >
                {sectionIcon}
              </span>
            )}
            <h2 className="text-lg sm:text-xl lg:text-2xl font-extrabold tracking-tight text-white">
              {title}
            </h2>
          </div>
          {subtitle && (
            <p className="text-xs sm:text-sm text-gray-400 leading-snug max-w-2xl">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Carousel Arrows (visible when scrollable) */}
          {(canScrollPrev || canScrollNext) && (
            <div className="hidden sm:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleScroll('prev')}
                disabled={!canScrollPrev}
                aria-label={isAr ? 'السابق' : 'Previous items'}
                className="w-9 h-9 rounded-xl bg-[#121316] border border-white/10 hover:border-[#00F0FF]/50 hover:text-[#00F0FF] text-white flex items-center justify-center transition-all disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                {isRTL ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
              </button>
              <button
                type="button"
                onClick={() => handleScroll('next')}
                disabled={!canScrollNext}
                aria-label={isAr ? 'التالي' : 'Next items'}
                className="w-9 h-9 rounded-xl bg-[#121316] border border-white/10 hover:border-[#00F0FF]/50 hover:text-[#00F0FF] text-white flex items-center justify-center transition-all disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                {isRTL ? <ChevronLeft size={17} /> : <ChevronRight size={17} />}
              </button>
            </div>
          )}

          {viewAllLink && (
            <Link
              to={viewAllLink}
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#00F0FF] hover:text-white transition-colors px-3 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/10"
            >
              <span>{viewAllLabel || t('common.view_all', isAr ? 'عرض الكل' : 'View All')}</span>
              <ArrowRight size={14} className={isRTL ? 'rotate-180' : ''} />
            </Link>
          )}
        </div>
      </div>

      {/* Carousel Track */}
      {loading ? (
        <div className="zl-carousel-track">
          {[...Array(6)].map((_, i) => (
            <div
              key={i}
              className="zl-carousel-item rounded-xl sm:rounded-2xl bg-[#121316] border border-white/5 overflow-hidden animate-pulse"
            >
              <div className="aspect-[2/3] bg-white/[0.04]" />
              <div className="p-3.5 space-y-2.5">
                <div className="h-3 bg-white/[0.06] rounded w-2/3" />
                <div className="h-4 bg-white/[0.08] rounded w-full" />
                <div className="h-8 bg-white/[0.05] rounded w-full mt-2" />
              </div>
            </div>
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="py-12 px-4 text-center rounded-2xl border border-dashed border-white/10 bg-[#121316]/60 text-sm text-gray-400">
          {emptyLabel}
        </div>
      ) : (
        <div
          ref={trackRef}
          onScroll={updateScrollButtons}
          className="zl-carousel-track pb-1"
        >
          {products.map((product) => (
            <div key={product.id} className="zl-carousel-item h-auto">
              <ProductCard {...product} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
