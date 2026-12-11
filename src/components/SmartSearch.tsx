import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Search, X, ArrowRight, Tag, Sparkles } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { formatPrice } from '../lib/utils';
import {
  computeProductPriceSummary,
  formatPriceRange,
  formatOriginalPriceRange,
} from '../lib/productNormalizer';
import { apiService } from '../lib/apiService';
import { useLanguage } from '../contexts/LanguageContext';
import { searchAndRankProducts } from '../lib/searchUtils';
import { ProductImage } from './ProductImage';

interface SmartSearchProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuery?: string;
}

// Global in-memory cache for sanitized catalog products
let cachedProducts: any[] | null = null;
let lastCacheTime = 0;
const CACHE_TTL = 60 * 1000; // 1 minute

export async function getCachedProducts(): Promise<any[]> {
  const now = Date.now();
  if (cachedProducts && cachedProducts.length > 0 && now - lastCacheTime < CACHE_TTL) {
    return cachedProducts;
  }
  try {
    const list = await apiService.getCatalogProducts();
    if (list.length > 0) {
      cachedProducts = list;
      lastCacheTime = now;
    }
    return list;
  } catch (err) {
    console.error('Failed to load products for search cache:', err);
    return cachedProducts || [];
  }
}

export default function SmartSearch({ isOpen, onClose, initialQuery = '' }: SmartSearchProps) {
  const { t, isRTL, language } = useLanguage();
  const [searchTerm, setSearchTerm] = useState(initialQuery);
  const [debouncedTerm, setDebouncedTerm] = useState(initialQuery);
  const [products, setProducts] = useState<any[]>(cachedProducts || []);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (isOpen) {
      if (!cachedProducts) {
        setLoading(true);
        getCachedProducts().then(items => {
          setProducts(items);
          setLoading(false);
        });
      } else {
        setProducts(cachedProducts);
      }
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
    }
  }, [isOpen]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedTerm(searchTerm);
    }, 150);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const results = useMemo(() => {
    if (!debouncedTerm.trim()) return [];
    return searchAndRankProducts(products, debouncedTerm).slice(0, 6);
  }, [products, debouncedTerm]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchTerm.trim()) return;
    onClose();
    navigate(`/shop?q=${encodeURIComponent(searchTerm.trim())}`);
  };

  const popularSearches = ['EA FC 25', 'PS5', 'PlayStation Plus', 'Grand Theft Auto V', 'Gift Cards', 'Hardware'];

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[1000] flex items-start justify-center pt-12 sm:pt-24 px-3 sm:px-6">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-[#0B0B0F]/85 backdrop-blur-md"
            onClick={onClose}
          />

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-2xl bg-[#121316] rounded-2xl border border-white/10 shadow-[0_20px_60px_rgba(0,0,0,0.8)] overflow-hidden z-10"
          >
            {/* Search Input Bar */}
            <form onSubmit={handleSubmit} className="relative border-b border-white/10 p-3 sm:p-4">
              <div className="relative flex items-center">
                <Search
                  size={18}
                  className="absolute start-3.5 text-gray-400 pointer-events-none"
                />
                <input
                  ref={inputRef}
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={t('search.placeholder', 'Search games, cards, hardware...')}
                  className="w-full bg-white/5 border border-white/10 rounded-xl py-3 ps-10 pe-24 text-sm sm:text-base text-white placeholder:text-gray-500 focus:outline-none focus:border-[#00F0FF] focus:ring-1 focus:ring-[#00F0FF] transition-all text-start"
                />
                <div className="absolute end-2.5 flex items-center gap-1">
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      className="p-1.5 text-gray-400 hover:text-white rounded-lg transition-colors"
                      aria-label={t('search.clear', 'Clear')}
                    >
                      <X size={16} />
                    </button>
                  )}
                  <button
                    type="submit"
                    className="px-3 py-1.5 bg-[#00F0FF] hover:bg-[#33F3FF] text-[#0B0B0F] rounded-lg text-xs font-black uppercase tracking-wider transition-all"
                  >
                    {t('nav.search', 'Search')}
                  </button>
                </div>
              </div>
            </form>

            {/* Results or Suggestions Body */}
            <div className="p-4 sm:p-6 max-h-[65dvh] overflow-y-auto space-y-4">
              {loading ? (
                <div className="py-12 flex flex-col items-center justify-center gap-3 text-gray-400">
                  <div className="w-8 h-8 border-2 border-[#00F0FF] border-t-transparent rounded-full animate-spin" />
                  <span className="text-xs font-bold">{t('search.searching', 'Searching catalog...')}</span>
                </div>
              ) : debouncedTerm.trim() && results.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-gray-400 px-1">
                    <span>
                      {t('search.results_for', 'Results')} ({results.length})
                    </span>
                    <button
                      type="button"
                      onClick={handleSubmit}
                      className="text-[#00F0FF] hover:underline flex items-center gap-1 text-xs"
                    >
                      {t('search.view_all_results', 'View in Shop')}
                      <ArrowRight size={12} className={isRTL ? 'rotate-180' : ''} />
                    </button>
                  </div>

                  <div className="divide-y divide-white/5">
                    {results.map((product) => {
                      const summary = computeProductPriceSummary(product);
                      const isAvailable = summary.isAvailable && product.stockStatus !== 'Out of Stock';
                      const priceText = formatPriceRange(
                        summary,
                        formatPrice,
                        t('product.unavailable', 'Unavailable')
                      );
                      const originalText = formatOriginalPriceRange(summary, formatPrice);
                      const displayName = language === 'ar' && product.nameAr ? product.nameAr : product.name;
                      const isHardware = (product.category || '').toLowerCase().includes('hardware');

                      return (
                        <Link
                          key={product.id}
                          to={`/product/${product.id}`}
                          onClick={onClose}
                          className="flex items-center gap-3.5 p-2.5 rounded-xl hover:bg-white/5 transition-all group"
                        >
                          <ProductImage
                            src={product.imageUrl}
                            alt={displayName}
                            fit={isHardware ? 'contain' : 'cover'}
                            compact
                            aspectRatio="w-11 aspect-[2/3]"
                            paddingClassName={isHardware ? 'p-1' : ''}
                            hoverZoom
                            className="rounded-lg border border-white/10 shrink-0"
                          />

                          <div className="flex-1 min-w-0 text-start">
                            <div className="flex items-center gap-1.5 text-[10px] font-bold text-gray-400 uppercase flex-wrap">
                              <span>{product.platform || 'Multi'}</span>
                              <span>·</span>
                              <span>{product.category}</span>
                              {!isAvailable && (
                                <>
                                  <span>·</span>
                                  <span className="text-red-400">{t('product.out_of_stock', 'Out of Stock')}</span>
                                </>
                              )}
                            </div>
                            <h4 className="text-sm font-bold text-white group-hover:text-[#00F0FF] transition-colors truncate mt-0.5">
                              {displayName}
                            </h4>
                          </div>

                          <div className="text-end shrink-0 max-w-[140px]">
                            <div
                              className={`text-xs sm:text-sm font-black tabular-nums leading-tight ${
                                isAvailable ? 'text-white' : 'text-rose-400'
                              }`}
                            >
                              {priceText}
                            </div>
                            {originalText && (
                              <div className="text-[10px] text-gray-500 line-through tabular-nums">
                                {originalText}
                              </div>
                            )}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ) : debouncedTerm.trim() && results.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <div className="w-12 h-12 rounded-full bg-white/5 mx-auto flex items-center justify-center text-gray-500">
                    <Search size={22} />
                  </div>
                  <h4 className="text-sm font-bold text-white">{t('search.no_results', 'No matching products found')}</h4>
                  <p className="text-xs text-gray-400 max-w-sm mx-auto">
                    {t('search.no_results_desc', 'Try searching with different terms or explore our catalog.')}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Sparkles size={14} className="text-[#00F0FF]" />
                    <span>{t('search.trending', 'Trending Searches')}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {popularSearches.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => {
                          setSearchTerm(item);
                          navigate(`/shop?q=${encodeURIComponent(item)}`);
                          onClose();
                        }}
                        className="px-3.5 py-2 bg-white/5 hover:bg-[#00F0FF]/15 hover:border-[#00F0FF]/40 border border-white/10 rounded-xl text-xs font-semibold text-gray-300 hover:text-[#00F0FF] transition-all flex items-center gap-2"
                      >
                        <Tag size={12} className="text-gray-500" />
                        <span>{item}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
