import React from 'react';
import { Link } from 'react-router-dom';
import { Heart, Scale, SlidersHorizontal } from 'lucide-react';
import { formatPrice } from '../lib/utils';
import {
  computeProductPriceSummary,
  formatPriceRange,
  formatOriginalPriceRange,
} from '../lib/productNormalizer';
import { useAuth } from '../App';
import { useLanguage } from '../contexts/LanguageContext';
import { ProductImage } from './ProductImage';

interface ProductCardProps {
  id: string;
  name: string;
  nameAr?: string;
  price?: number;
  pricePS4Primary?: number;
  pricePS5Primary?: number;
  priceSecondary?: number;
  discount: number;
  imageUrl: string;
  category: string;
  platform: string;
  stockStatus: string;
  description?: string;
  platformsConfig?: any;
  topUpPackages?: any[];
  subscriptionPlans?: any[];
  hardwareConfig?: any;
  inStock?: boolean;
  [key: string]: any;
}

export default function ProductCard(props: ProductCardProps) {
  const {
    id,
    name,
    nameAr,
    discount,
    imageUrl,
    category,
    platform,
    stockStatus,
    description,
  } = props;

  const { wishlist, toggleWishlist, compareList, toggleCompare } = useAuth();
  const { language, t } = useLanguage();

  const priceSummary = computeProductPriceSummary(props);
  const isCurrentlyInStock = priceSummary.isAvailable && stockStatus !== 'Out of Stock';

  const priceText = formatPriceRange(
    priceSummary,
    formatPrice,
    t('product.out_of_stock', 'Out of Stock')
  );
  const originalPriceText = formatOriginalPriceRange(priceSummary, formatPrice);

  const isWishlisted = wishlist.includes(id);
  const isComparing = compareList.some((p) => p.id === id);

  const catLower = (category || '').toLowerCase();
  const isHardware =
    catLower.includes('hardware') ||
    catLower.includes('accessor') ||
    catLower.includes('console') ||
    catLower.includes('controller') ||
    catLower.includes('headset');

  const displayName = language === 'ar' && nameAr ? nameAr : name;

  const handleToggleWishlist = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWishlist(id);
  };

  const handleToggleCompare = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggleCompare({
      ...props,
      id,
      name,
      price: typeof props.price === 'number' ? props.price : priceSummary.minPrice,
      discount,
      imageUrl,
      category,
      platform,
      stockStatus: isCurrentlyInStock ? 'In Stock' : 'Out of Stock',
      description: description || '',
    });
  };

  return (
    <article className="group relative bg-[#121316] rounded-xl sm:rounded-2xl border border-white/10 hover:border-[#00F0FF]/50 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_32px_rgba(0,0,0,0.65)] flex flex-col h-full overflow-hidden">
      {/* TOP: Portrait 2:3 Cover Artwork + Overlay Controls */}
      <div className="relative w-full aspect-[2/3] overflow-hidden border-b border-white/10 bg-[#0B0C10] shrink-0">
        {/* Top Overlay Controls (Discount + Wishlist / Compare) */}
        <div className="absolute top-2.5 inset-x-2.5 z-20 flex items-start justify-between gap-2 pointer-events-none">
          {discount > 0 ? (
            <span className="px-2 py-0.5 rounded-md bg-[#00F0FF] text-[#0B0B0F] text-[10px] font-black uppercase tracking-tight shadow-md">
              -{discount}%
            </span>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={handleToggleWishlist}
              aria-label={
                isWishlisted
                  ? t('product.remove_from_wishlist', 'Remove from wishlist')
                  : t('product.add_to_wishlist', 'Add to wishlist')
              }
              className={`w-9 h-9 rounded-lg flex items-center justify-center transition-all duration-150 cursor-pointer ${
                isWishlisted
                  ? 'bg-red-500/25 text-red-400 border border-red-500/40 backdrop-blur-md'
                  : 'bg-[#0B0B0F]/80 backdrop-blur-md text-gray-200 hover:text-white border border-white/15 opacity-95 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100'
              }`}
            >
              <Heart size={15} fill={isWishlisted ? 'currentColor' : 'none'} />
            </button>

            <button
              type="button"
              onClick={handleToggleCompare}
              aria-label={t('product.compare', 'Compare product')}
              className={`w-9 h-9 rounded-lg flex items-center justify-center transition-all duration-150 cursor-pointer ${
                isComparing
                  ? 'bg-[#00F0FF] text-[#0B0B0F] border border-[#00F0FF] shadow-md'
                  : 'bg-[#0B0B0F]/80 backdrop-blur-md text-gray-200 hover:text-white border border-white/15 opacity-95 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100'
              }`}
            >
              <Scale size={14} />
            </button>
          </div>
        </div>

        {/* Portrait Cover Link */}
        <Link to={`/product/${id}`} className="block w-full h-full">
          <ProductImage
            src={imageUrl}
            alt={displayName}
            role={isHardware ? 'logo' : 'cover'}
            fit={isHardware ? 'contain' : 'cover'}
            aspectRatio="w-full h-full"
            paddingClassName={isHardware ? 'p-3' : ''}
            bgClassName={isHardware ? 'bg-gradient-to-b from-[#161821] to-[#0B0C10]' : 'bg-[#0B0C10]'}
            hoverZoom
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#121316]/60 to-transparent z-10"
          />
        </Link>
      </div>

      {/* BOTTOM: Compact Metadata, Title, Price Range & Choose Options CTA */}
      <div className="p-3 sm:p-3.5 flex-1 flex flex-col justify-between gap-2.5 text-start">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-gray-400 font-medium min-w-0 truncate">
            <span className="text-gray-300 shrink-0">{platform || 'Multi'}</span>
            <span aria-hidden="true" className="text-gray-600 shrink-0">·</span>
            <span className="truncate">{category}</span>
            <span aria-hidden="true" className="text-gray-600 shrink-0">·</span>
            <span
              className={`shrink-0 font-semibold ${
                isCurrentlyInStock ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {isCurrentlyInStock ? t('product.in_stock', 'In Stock') : t('product.out_of_stock', 'Out of Stock')}
            </span>
          </div>

          <Link to={`/product/${id}`} className="block">
            <h3
              className="text-xs sm:text-sm font-bold text-white group-hover:text-[#00F0FF] transition-colors line-clamp-2 leading-snug min-h-[2.45em]"
              title={displayName}
            >
              {displayName}
            </h3>
          </Link>
        </div>

        {/* Dynamic Variant Price Range & Choose Options Link */}
        <div className="pt-2.5 border-t border-white/5 flex flex-col gap-2 mt-auto">
          <div className="flex flex-col min-w-0 gap-0.5">
            <span
              className={`text-xs sm:text-sm font-black tabular-nums whitespace-normal break-words leading-tight ${
                isCurrentlyInStock ? 'text-white' : 'text-rose-400'
              }`}
            >
              {priceText}
            </span>
            {originalPriceText && (
              <span className="text-[10px] text-gray-500 line-through tabular-nums whitespace-normal break-words leading-tight">
                {originalPriceText}
              </span>
            )}
          </div>

          <Link
            to={`/product/${id}`}
            className={`w-full min-h-[36px] py-2 px-3 rounded-lg text-[11px] font-bold transition-all duration-150 flex items-center justify-center gap-1.5 ${
              isCurrentlyInStock
                ? 'bg-[#00F0FF] hover:bg-[#33F3FF] text-[#0B0B0F] shadow-[0_0_12px_rgba(0,240,255,0.2)] active:scale-[0.98]'
                : 'bg-white/5 hover:bg-white/10 text-gray-300 border border-white/10'
            }`}
          >
            {isCurrentlyInStock && <SlidersHorizontal size={13} className="shrink-0" />}
            <span className="truncate">
              {isCurrentlyInStock
                ? t('product.choose_options', 'Choose Options')
                : t('product.unavailable', 'Unavailable')}
            </span>
          </Link>
        </div>
      </div>
    </article>
  );
}
