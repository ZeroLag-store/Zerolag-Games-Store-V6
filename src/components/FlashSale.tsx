import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Zap, SlidersHorizontal, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatPrice } from '../lib/utils';
import {
  ProductPriceSummary,
  formatPriceRange,
  formatOriginalPriceRange,
} from '../lib/productNormalizer';
import { ProductImage } from './ProductImage';
import { useLanguage } from '../contexts/LanguageContext';

interface FlashSaleProps {
  productId: string;
  name: string;
  nameAr?: string;
  price: number;
  priceSummary?: ProductPriceSummary;
  discount: number;
  imageUrl: string;
  category?: string;
  endTime: Date;
}

export default function FlashSale({
  productId,
  name,
  nameAr,
  price,
  priceSummary,
  discount,
  imageUrl,
  category = '',
  endTime,
}: FlashSaleProps) {
  const { language, isRTL, t } = useLanguage();
  const isAr = language === 'ar';

  const [timeLeft, setTimeLeft] = useState({
    hours: 0,
    minutes: 0,
    seconds: 0,
  });

  useEffect(() => {
    const updateTimer = () => {
      const now = Date.now();
      const distance = endTime.getTime() - now;
      if (distance <= 0) {
        setTimeLeft({ hours: 0, minutes: 0, seconds: 0 });
        return;
      }
      setTimeLeft({
        hours: Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)),
        minutes: Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60)),
        seconds: Math.floor((distance % (1000 * 60)) / 1000),
      });
    };

    updateTimer();
    const timer = setInterval(updateTimer, 1000);
    return () => clearInterval(timer);
  }, [endTime]);

  const finalPrice = price * (1 - discount / 100);
  const priceDisplay = priceSummary
    ? formatPriceRange(priceSummary, formatPrice, t('product.unavailable', 'Unavailable'))
    : formatPrice(finalPrice);
  const originalPriceDisplay = priceSummary
    ? formatOriginalPriceRange(priceSummary, formatPrice)
    : formatPrice(price);
  const displayName = isAr && nameAr ? nameAr : name;
  const isHardware = category.toLowerCase().includes('hardware');

  return (
    <div className="relative rounded-2xl sm:rounded-3xl overflow-hidden border border-[#00F0FF]/25 bg-gradient-to-br from-[#121624] via-[#121319] to-[#1A1330] shadow-2xl">
      {/* Subtle ambient glow accents */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -end-24 w-72 h-72 rounded-full bg-[#00F0FF]/12 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -start-24 w-72 h-72 rounded-full bg-[#6C5CE7]/20 blur-3xl"
      />

      <div className="relative p-5 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
        <div className="lg:col-span-8 space-y-5 min-w-0 text-start">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-[#00F0FF] text-[#0B0B0F] rounded-full text-xs font-black uppercase tracking-wider shadow-lg">
              <Zap size={14} fill="currentColor" />
              <span>{isAr ? 'عرض محدود' : 'Flash Deal'}</span>
              <span>-{discount}%</span>
            </span>

            <div className="flex items-center gap-1.5" dir="ltr">
              {[timeLeft.hours, timeLeft.minutes, timeLeft.seconds].map((t, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <div className="w-10 h-10 sm:w-11 sm:h-11 bg-[#0B0B0F]/80 border border-white/15 rounded-xl flex items-center justify-center text-sm sm:text-base font-black text-white tabular-nums">
                    {t.toString().padStart(2, '0')}
                  </div>
                  {i < 2 && <span className="font-bold text-gray-500 text-base">:</span>}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-white leading-tight">
              {displayName}
            </h2>
            <p className="text-gray-300 text-xs sm:text-sm max-w-xl leading-relaxed">
              {isAr
                ? 'خصم لفترة محدودة على أحد أبرز إصدارات المتجر مع تسليم رقمي فوري وضمان شامل.'
                : 'Limited-time offer on one of our most popular releases, ready for instant dispatch with 1-year warranty coverage.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 sm:gap-6 pt-1">
            <div>
              {originalPriceDisplay && (
                <div className="text-gray-400 text-xs font-semibold line-through tabular-nums">
                  {originalPriceDisplay}
                </div>
              )}
              <div className="text-2xl sm:text-3xl font-black text-[#00F0FF] tabular-nums">
                {priceDisplay}
              </div>
            </div>

            <Link
              to={`/product/${productId}`}
              className="px-6 py-3.5 bg-[#00F0FF] hover:bg-[#33F3FF] text-[#0B0B0F] rounded-xl font-black uppercase tracking-wider text-xs transition-all shadow-[0_0_24px_rgba(0,240,255,0.25)] inline-flex items-center gap-2.5"
            >
              <SlidersHorizontal size={16} />
              <span>{t('product.choose_options', isAr ? 'اختر النسخة' : 'Choose Options')}</span>
              <ArrowRight size={14} className={isRTL ? 'rotate-180' : ''} />
            </Link>
          </div>
        </div>

        <div className="lg:col-span-4 flex items-center justify-center">
          <Link to={`/product/${productId}`} className="block group">
            <motion.div
              whileHover={{ y: -4 }}
              transition={{ duration: 0.25 }}
              className="w-[160px] sm:w-[190px] lg:w-[215px] aspect-[2/3] rounded-2xl overflow-hidden border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.65)] bg-[#0B0C10]"
            >
              <ProductImage
                src={imageUrl}
                alt={displayName}
                role={isHardware ? 'logo' : 'cover'}
                fit={isHardware ? 'contain' : 'cover'}
                paddingClassName={isHardware ? 'p-3' : ''}
                priority
                aspectRatio="w-full h-full"
                hoverZoom
              />
            </motion.div>
          </Link>
        </div>
      </div>
    </div>
  );
}
