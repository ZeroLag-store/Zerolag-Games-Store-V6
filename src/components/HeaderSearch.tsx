import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, ChevronRight } from 'lucide-react';
import { searchProducts, SearchResult } from '../lib/searchIndex';
import { formatPrice } from '../lib/utils';
import {
  computeProductPriceSummary,
  formatPriceRange,
} from '../lib/productNormalizer';
import { useLanguage } from '../contexts/LanguageContext';
import { apiService } from '../lib/apiService';
import { ProductImage } from './ProductImage';

interface HeaderSearchProps {
  className?: string;
  onSelect?: () => void;
  autoFocus?: boolean;
}

export default function HeaderSearch({ className = '', onSelect, autoFocus = false }: HeaderSearchProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [productsCache, setProductsCache] = useState<any[]>([]);
  const { t, isRTL, language } = useLanguage();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load sanitized products once into cache for instant zero-latency search
  useEffect(() => {
    let isMounted = true;
    const loadCatalog = async () => {
      try {
        const list = await apiService.getCatalogProducts();
        if (isMounted) {
          setProductsCache(list);
        }
      } catch (err) {
        console.warn('Search catalog cache load notice:', err);
      }
    };
    loadCatalog();
    return () => {
      isMounted = false;
    };
  }, []);

  // Debounced search evaluation
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchTerm.trim().length >= 2) {
        const hits = searchProducts(productsCache, searchTerm, 6);
        setResults(hits);
        setIsOpen(true);
        setSelectedIndex(-1);
      } else {
        setResults([]);
        setIsOpen(false);
      }
    }, 120);

    return () => clearTimeout(timer);
  }, [searchTerm, productsCache]);

  // Click outside listener to dismiss suggestions
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen || results.length === 0) {
      if (e.key === 'Enter' && searchTerm.trim()) {
        e.preventDefault();
        handleSubmit(e);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev < results.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev > 0 ? prev - 1 : results.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedIndex >= 0 && results[selectedIndex]) {
        handleProductClick(results[selectedIndex].product.id);
      } else {
        handleSubmit(e);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      inputRef.current?.blur();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchTerm.trim()) return;
    setIsOpen(false);
    navigate(`/shop?q=${encodeURIComponent(searchTerm.trim())}`);
    if (onSelect) onSelect();
  };

  const handleProductClick = (productId: string) => {
    setIsOpen(false);
    setSearchTerm('');
    navigate(`/product/${productId}`);
    if (onSelect) onSelect();
  };

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <form onSubmit={handleSubmit} className="relative flex items-center w-full">
        <input
          ref={inputRef}
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onFocus={() => {
            if (searchTerm.trim().length >= 2 && results.length > 0) {
              setIsOpen(true);
            }
          }}
          onKeyDown={handleKeyDown}
          autoFocus={autoFocus}
          placeholder={t('nav.search_placeholder') || 'Search games, accounts, top-ups...'}
          className="w-full bg-[#121316] text-white placeholder-gray-500 text-xs sm:text-sm rounded-xl py-2 ps-9 pe-9 border border-white/10 focus:border-[#00F0FF]/60 focus:bg-[#16171B] focus:outline-none transition-all text-start"
          autoComplete="off"
          spellCheck="false"
        />

        {/* Search icon */}
        <div className="absolute start-3 pointer-events-none text-gray-400">
          <Search size={15} />
        </div>

        {/* Clear button */}
        {searchTerm && (
          <button
            type="button"
            onClick={() => {
              setSearchTerm('');
              setResults([]);
              setIsOpen(false);
              inputRef.current?.focus();
            }}
            aria-label={t('search.clear', 'Clear search')}
            className="absolute end-2.5 p-1 text-gray-400 hover:text-white transition-colors"
          >
            <X size={14} />
          </button>
        )}
      </form>

      {/* Auto-suggest dropdown */}
      {isOpen && (
        <div className="absolute top-full mt-2 start-0 w-full sm:min-w-[340px] bg-[#121318] border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50 divide-y divide-white/5 text-start">
          {results.length > 0 ? (
            <div className="py-1">
              <div className="px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-500">
                {language === 'ar' ? 'نتائج البحث' : 'Suggestions'}
              </div>

              {results.map(({ product }, idx) => {
                const summary = computeProductPriceSummary(product);
                const isAvailable = summary.isAvailable && product.stockStatus !== 'Out of Stock';
                const priceText = formatPriceRange(
                  summary,
                  formatPrice,
                  t('product.unavailable', 'Unavailable')
                );

                const isSelected = idx === selectedIndex;
                const displayName = language === 'ar' && (product as any).nameAr ? (product as any).nameAr : product.name;
                const isHardware = (product.category || '').toLowerCase().includes('hardware');

                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => handleProductClick(product.id)}
                    className={`w-full px-3.5 py-2.5 flex items-center gap-3 transition-colors ${
                      isSelected ? 'bg-white/10' : 'hover:bg-white/5'
                    }`}
                  >
                    <ProductImage
                      src={product.imageUrl}
                      alt={displayName}
                      fit={isHardware ? 'contain' : 'cover'}
                      compact
                      aspectRatio="w-9 aspect-[2/3]"
                      paddingClassName={isHardware ? 'p-1' : ''}
                      className="rounded-md border border-white/10 shrink-0"
                    />

                    <div className="flex-1 min-w-0 text-start">
                      <div className="flex items-center gap-1.5 text-[10px] text-[#00F0FF] font-mono uppercase tracking-wider">
                        <span className="truncate">{product.platform || 'PlayStation'}</span>
                        <span className="text-gray-600">·</span>
                        <span className="text-gray-400 truncate">{product.category || 'Game'}</span>
                      </div>
                      <div className="text-xs font-bold text-white truncate leading-snug mt-0.5">
                        {displayName}
                      </div>
                    </div>

                    <div className="text-end shrink-0 max-w-[130px]">
                      <div
                        className={`text-xs font-black font-mono tabular-nums leading-tight ${
                          isAvailable ? 'text-white' : 'text-rose-400'
                        }`}
                      >
                        {priceText}
                      </div>
                      {product.discount && product.discount > 0 && isAvailable && (
                        <span className="text-[10px] text-[#00F0FF] font-bold">
                          -{product.discount}%
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={handleSubmit}
                className="w-full px-4 py-2.5 bg-white/[0.02] hover:bg-white/[0.06] text-xs font-bold uppercase tracking-wider text-[#00F0FF] flex items-center justify-between border-t border-white/5 transition-colors"
              >
                <span>
                  {t('common.view_all') || 'View all results'} ({results.length}+)
                </span>
                <ChevronRight size={14} className={isRTL ? 'rotate-180' : ''} />
              </button>
            </div>
          ) : (
            <div className="p-4 text-center text-xs text-gray-400">
              {t('shop.no_products') || 'No products found matching your search.'}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
