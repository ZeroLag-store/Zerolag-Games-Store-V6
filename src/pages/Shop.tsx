import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import ProductCard from '../components/ProductCard';
import { Filter, Search, X, ChevronDown, SlidersHorizontal, RotateCcw, AlertTriangle, RefreshCcw } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../App';
import { useLanguage } from '../contexts/LanguageContext';
import { searchAndRankProducts } from '../lib/searchUtils';
import { apiService, CatalogLoadError } from '../lib/apiService';
import { computeProductPriceSummary } from '../lib/productNormalizer';

export default function Shop() {
  const { taxonomies } = useAuth();
  const { t, language } = useLanguage();
  const isAr = language === 'ar';
  const [searchParams, setSearchParams] = useSearchParams();

  const [products, setProducts] = useState<any[]>([]);
  const [homepageSections, setHomepageSections] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<CatalogLoadError | null>(null);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  // Read URL query parameters
  const searchQuery = searchParams.get('q') || '';
  const activeCategory = searchParams.get('category') || 'All';
  const activePlatform = searchParams.get('platform') || 'All';
  const activeSubcategory = searchParams.get('subcategory') || 'All';
  const activeSectionId = searchParams.get('homepage_section') || '';
  const sortBy = searchParams.get('sort') || (searchQuery ? 'relevance' : 'newest');
  const minPriceParam = searchParams.get('minPrice') || '';
  const maxPriceParam = searchParams.get('maxPrice') || '';
  const onlyInStockParam = searchParams.get('inStock') === 'true';
  const onlyDiscountedParam = searchParams.get('discounted') === 'true';

  const [searchInput, setSearchInput] = useState(searchQuery);

  useEffect(() => {
    setSearchInput(searchQuery);
  }, [searchQuery]);

  // Debounced URL update for search input
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== searchQuery) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            if (searchInput.trim()) {
              next.set('q', searchInput.trim());
            } else {
              next.delete('q');
            }
            return next;
          },
          { replace: true }
        );
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, searchQuery, setSearchParams]);

  useEffect(() => {
    if (isMobileFilterOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isMobileFilterOpen]);

  const loadShopCatalog = useCallback(async (bypassDedup = false) => {
    setLoading(true);
    setCatalogError(null);
    try {
      const list = await apiService.getCatalogProducts({ bypassDedup });
      setProducts(list);
    } catch (err: any) {
      console.error('Failed to load products in Shop:', err);
      setCatalogError(
        err instanceof CatalogLoadError
          ? err
          : new CatalogLoadError({
              category: 'UNEXPECTED_ERROR',
              code: 'shop_fetch_failed',
              message: err?.message || String(err),
              userMessage: isAr
                ? 'تعذر تحميل المنتجات في المتجر حالياً. يرجى المحاولة مرة أخرى.'
                : 'Unable to load store catalog right now. Please try again.',
            })
      );
    } finally {
      setLoading(false);
    }
  }, [isAr]);

  // Fetch sanitized storefront catalog (never exposes numeric stock counts)
  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setCatalogError(null);
    apiService
      .getCatalogProducts()
      .then((list) => {
        if (isMounted) {
          setProducts(list);
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error('Failed to load products in Shop:', err);
        if (isMounted) {
          setCatalogError(
            err instanceof CatalogLoadError
              ? err
              : new CatalogLoadError({
                  category: 'UNEXPECTED_ERROR',
                  code: 'shop_fetch_failed',
                  message: err?.message || String(err),
                  userMessage: isAr
                    ? 'تعذر تحميل المنتجات في المتجر حالياً. يرجى المحاولة مرة أخرى.'
                    : 'Unable to load store catalog right now. Please try again.',
                })
          );
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [isAr]);

  // Load homepage_sections when a section deep-link is active
  useEffect(() => {
    if (!activeSectionId) {
      setHomepageSections([]);
      return;
    }
    const unsub = onSnapshot(collection(db, 'homepage_sections'), (snap) => {
      setHomepageSections(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, [activeSectionId]);

  const activeSectionObj = useMemo(
    () => homepageSections.find((s) => s.id === activeSectionId),
    [homepageSections, activeSectionId]
  );

  const categoriesList = useMemo(() => {
    const raw = taxonomies?.categories || [];
    if (raw.length > 0) {
      return ['All', ...raw.filter((c: any) => !c.isHidden).map((c: any) => c.name)];
    }
    return ['All', 'Games', 'Subscriptions', 'Gift Cards', 'Top Up', 'Hardware'];
  }, [taxonomies]);

  const platformsList = useMemo(() => {
    const raw = taxonomies?.platforms || [];
    if (raw.length > 0) {
      return ['All', ...raw.filter((p: any) => !p.isHidden).map((p: any) => p.name)];
    }
    return ['All', 'PS5', 'PS4', 'PC', 'Xbox'];
  }, [taxonomies]);

  const activeSubcategories = useMemo(() => {
    if (activeCategory === 'All') return [];
    const catObj = (taxonomies?.categories || []).find(
      (c: any) => c.name.toLowerCase() === activeCategory.toLowerCase()
    );
    return catObj?.subcategories || [];
  }, [activeCategory, taxonomies]);

  const updateParam = (key: string, value: string | null) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value === null || value === '' || value === 'All') {
        next.delete(key);
      } else {
        next.set(key, value);
      }
      if (key === 'category') {
        next.delete('subcategory');
      }
      return next;
    });
  };

  const clearAllFilters = () => {
    setSearchInput('');
    setSearchParams(new URLSearchParams());
  };

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (activeCategory !== 'All') count++;
    if (activePlatform !== 'All') count++;
    if (activeSubcategory !== 'All') count++;
    if (activeSectionId) count++;
    if (minPriceParam) count++;
    if (maxPriceParam) count++;
    if (onlyInStockParam) count++;
    if (onlyDiscountedParam) count++;
    return count;
  }, [
    activeCategory,
    activePlatform,
    activeSubcategory,
    activeSectionId,
    minPriceParam,
    maxPriceParam,
    onlyInStockParam,
    onlyDiscountedParam,
  ]);

  const filteredProducts = useMemo(() => {
    let list = [...products];

    if (activeSectionId && activeSectionObj && Array.isArray(activeSectionObj.assignedProductIds)) {
      list = list.filter((p) => activeSectionObj.assignedProductIds.includes(p.id));
    }

    if (searchQuery.trim()) {
      list = searchAndRankProducts(list, searchQuery.trim());
    }

    if (activeCategory !== 'All') {
      list = list.filter((p) => {
        const cat = p.category || '';
        if (activeCategory === 'Games') {
          return (
            cat === 'Games' ||
            cat === 'Action' ||
            cat === 'RPG' ||
            !['Subscriptions', 'Gift Cards', 'Hardware', 'Services', 'Top Up'].includes(cat)
          );
        }
        return cat.toLowerCase() === activeCategory.toLowerCase();
      });
    }

    if (activePlatform !== 'All') {
      list = list.filter((p) => {
        const plat = (p.platform || '').toLowerCase();
        return plat.includes(activePlatform.toLowerCase());
      });
    }

    if (activeSubcategory !== 'All') {
      list = list.filter((p) => (p.subcategory || '').toLowerCase() === activeSubcategory.toLowerCase());
    }

    if (onlyInStockParam) {
      list = list.filter((p) => {
        const summary = computeProductPriceSummary(p);
        return summary.isAvailable && p.stockStatus !== 'Out of Stock';
      });
    }

    if (onlyDiscountedParam) {
      list = list.filter((p) => (p.discount || 0) > 0);
    }

    const minVal = parseFloat(minPriceParam);
    if (!isNaN(minVal)) {
      list = list.filter((p) => {
        const summary = computeProductPriceSummary(p);
        return summary.isAvailable && summary.maxPrice >= minVal;
      });
    }

    const maxVal = parseFloat(maxPriceParam);
    if (!isNaN(maxVal)) {
      list = list.filter((p) => {
        const summary = computeProductPriceSummary(p);
        return summary.isAvailable && summary.minPrice <= maxVal;
      });
    }

    if (sortBy === 'price-low') {
      list.sort((a, b) => {
        const sA = computeProductPriceSummary(a);
        const sB = computeProductPriceSummary(b);
        if (!sA.isAvailable && sB.isAvailable) return 1;
        if (sA.isAvailable && !sB.isAvailable) return -1;
        return sA.minPrice - sB.minPrice;
      });
    } else if (sortBy === 'price-high') {
      list.sort((a, b) => {
        const sA = computeProductPriceSummary(a);
        const sB = computeProductPriceSummary(b);
        if (!sA.isAvailable && sB.isAvailable) return 1;
        if (sA.isAvailable && !sB.isAvailable) return -1;
        return sB.maxPrice - sA.maxPrice;
      });
    } else if (sortBy === 'newest') {
      list.sort((a, b) => {
        const tA = a.createdAt?.seconds || 0;
        const tB = b.createdAt?.seconds || 0;
        return tB - tA;
      });
    }

    return list;
  }, [
    products,
    activeSectionId,
    activeSectionObj,
    searchQuery,
    activeCategory,
    activePlatform,
    activeSubcategory,
    onlyInStockParam,
    onlyDiscountedParam,
    minPriceParam,
    maxPriceParam,
    sortBy,
  ]);

  return (
    <div className="zl-container py-6 space-y-5 min-h-screen">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pt-2 border-b border-white/10 pb-5">
        <div className="space-y-1 min-w-0">
          <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-white">
            {activeSectionObj
              ? isAr && activeSectionObj.titleAr
                ? activeSectionObj.titleAr
                : activeSectionObj.titleEn || activeSectionObj.title
              : t('shop.title', 'Game Store')}
          </h1>
          <p className="text-xs sm:text-sm text-gray-400">
            {t('shop.subtitle', 'Explore verified digital accounts, keys, subscriptions & gaming gear')}
          </p>
        </div>

        {/* Search, Sort & Mobile Filter Toolbar */}
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <div className="relative flex-1 min-w-[160px] sm:min-w-[240px] lg:w-72">
            <Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('search.placeholder', 'Search games, cards, hardware...')}
              className="w-full bg-[#151619] border border-white/10 rounded-xl py-2.5 ps-9 pe-8 text-xs sm:text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-[#00F0FF] transition-all text-start"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label={t('search.clear', 'Clear search')}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white p-1"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="relative shrink-0">
            <select
              value={sortBy}
              onChange={(e) => updateParam('sort', e.target.value)}
              aria-label={isAr ? 'ترتيب المنتجات' : 'Sort products'}
              className="appearance-none bg-[#151619] border border-white/10 rounded-xl py-2.5 ps-3 pe-8 text-xs font-semibold text-gray-200 hover:text-white focus:outline-none focus:border-[#00F0FF] cursor-pointer min-h-[40px]"
            >
              {searchQuery && (
                <option value="relevance" className="bg-[#151619]">
                  {t('shop.sort_relevance', 'Most Relevant')}
                </option>
              )}
              <option value="newest" className="bg-[#151619]">
                {t('shop.sort_newest', 'Newest Arrivals')}
              </option>
              <option value="price-low" className="bg-[#151619]">
                {t('shop.sort_price_low', 'Price: Low to High')}
              </option>
              <option value="price-high" className="bg-[#151619]">
                {t('shop.sort_price_high', 'Price: High to Low')}
              </option>
            </select>
            <ChevronDown size={14} className="absolute end-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>

          <button
            type="button"
            onClick={() => setIsMobileFilterOpen(true)}
            className="md:hidden min-h-[40px] flex items-center gap-1.5 px-3 py-2 bg-[#151619] border border-white/10 hover:border-[#00F0FF] rounded-xl text-xs font-bold text-gray-200 shrink-0"
          >
            <SlidersHorizontal size={14} className="text-[#00F0FF]" />
            <span>{t('shop.filters', 'Filters')}</span>
            {activeFilterCount > 0 && (
              <span className="w-4 h-4 bg-[#00F0FF] text-[#0B0B0F] rounded-full text-[10px] font-black flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Category Segmented Navigation Bar */}
      <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide py-1">
        {categoriesList.map((cat) => {
          const isActive = activeCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => updateParam('category', cat)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer min-h-[38px] ${
                isActive
                  ? 'bg-[#00F0FF] text-[#0B0B0F] shadow-[0_0_12px_rgba(0,240,255,0.25)]'
                  : 'bg-[#151619] border border-white/10 text-gray-300 hover:text-white hover:border-white/20'
              }`}
            >
              {cat === 'All' ? t('shop.all', 'All') : cat}
            </button>
          );
        })}
      </div>

      {/* Subcategory Bar */}
      {activeSubcategories.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide py-1 border-t border-white/5 pt-2">
          {['All', ...activeSubcategories.map((s: any) => (typeof s === 'string' ? s : s.name))].map((sub) => {
            const isActive = (sub === 'All' && activeSubcategory === 'All') || activeSubcategory === sub;
            return (
              <button
                key={sub}
                type="button"
                onClick={() => updateParam('subcategory', sub)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  isActive ? 'bg-[#00F0FF]/15 text-[#00F0FF] border border-[#00F0FF]/30' : 'bg-white/5 text-gray-400 hover:text-white'
                }`}
              >
                {sub === 'All' ? t('shop.all', 'All') : sub}
              </button>
            );
          })}
        </div>
      )}

      {/* Main Layout: Sidebar Filters (Desktop) + Product Grid */}
      <div className="grid grid-cols-1 md:grid-cols-[230px_minmax(0,1fr)] lg:grid-cols-[256px_minmax(0,1fr)] xl:grid-cols-[276px_minmax(0,1fr)] gap-6 xl:gap-7 items-start">
        <aside className="hidden md:block bg-[#121316] rounded-2xl border border-white/10 p-5 space-y-6 sticky top-24">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-white">
              <Filter size={15} className="text-[#00F0FF]" />
              <span>{t('shop.filters', 'Filters')}</span>
            </div>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs text-gray-400 hover:text-red-400 font-semibold transition-colors"
              >
                {t('shop.clear_all', 'Clear All')}
              </button>
            )}
          </div>

          {/* Platform Filters */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
              {t('shop.platforms', 'Platforms')}
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {platformsList.map((plat) => {
                const isActive = activePlatform === plat;
                return (
                  <button
                    key={plat}
                    type="button"
                    onClick={() => updateParam('platform', plat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[#00F0FF] text-[#0B0B0F]'
                        : 'bg-white/5 text-gray-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {plat === 'All' ? t('shop.all', 'All') : plat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Availability & Offers */}
          <div className="space-y-3 pt-3 border-t border-white/10">
            <label className="flex items-center gap-2.5 cursor-pointer text-xs font-medium text-gray-300 hover:text-white select-none">
              <input
                type="checkbox"
                checked={onlyInStockParam}
                onChange={(e) => updateParam('inStock', e.target.checked ? 'true' : null)}
                className="w-4 h-4 rounded border-white/20 bg-white/5 text-[#00F0FF] focus:ring-0 focus:ring-offset-0 cursor-pointer"
              />
              <span>{t('shop.in_stock_only', 'In Stock Only')}</span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer text-xs font-medium text-gray-300 hover:text-white select-none">
              <input
                type="checkbox"
                checked={onlyDiscountedParam}
                onChange={(e) => updateParam('discounted', e.target.checked ? 'true' : null)}
                className="w-4 h-4 rounded border-white/20 bg-white/5 text-[#00F0FF] focus:ring-0 focus:ring-offset-0 cursor-pointer"
              />
              <span>{t('shop.on_sale_only', 'Special Offers')}</span>
            </label>
          </div>

          {/* Price Range Filter */}
          <div className="space-y-2.5 pt-3 border-t border-white/10">
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
              {t('shop.price_range', 'Price Range')} ({t('common.currency', 'EGP')})
            </h4>
            <div className="flex items-center gap-2">
              <input
                type="number"
                placeholder={t('shop.min_price', 'Min')}
                value={minPriceParam}
                onChange={(e) => updateParam('minPrice', e.target.value)}
                className="w-1/2 bg-white/5 border border-white/10 rounded-lg py-1.5 px-2.5 text-xs text-white placeholder:text-gray-500 focus:outline-none focus:border-[#00F0FF]"
              />
              <span className="text-gray-500 text-xs">-</span>
              <input
                type="number"
                placeholder={t('shop.max_price', 'Max')}
                value={maxPriceParam}
                onChange={(e) => updateParam('maxPrice', e.target.value)}
                className="w-1/2 bg-white/5 border border-white/10 rounded-lg py-1.5 px-2.5 text-xs text-white placeholder:text-gray-500 focus:outline-none focus:border-[#00F0FF]"
              />
            </div>
          </div>
        </aside>

        {/* Products Grid */}
        <section className="min-w-0 space-y-4">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>
              {t('shop.showing', 'Showing')}{' '}
              <strong className="text-white tabular-nums">{filteredProducts.length}</strong>{' '}
              {t('shop.products', 'products')}
            </span>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="flex items-center gap-1.5 text-xs font-bold text-[#00F0FF] hover:underline cursor-pointer"
              >
                <RotateCcw size={12} />
                <span>{t('shop.reset_filters', 'Reset Filters')}</span>
              </button>
            )}
          </div>

          {loading ? (
            <div className="product-grid">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => (
                <div key={i} className="bg-[#121316] rounded-xl sm:rounded-2xl border border-white/5 overflow-hidden flex flex-col">
                  <div className="aspect-[2/3] bg-white/5 animate-pulse" />
                  <div className="p-3 sm:p-3.5 space-y-2">
                    <div className="h-2.5 w-3/4 bg-white/5 rounded animate-pulse" />
                    <div className="h-4 w-full bg-white/5 rounded animate-pulse" />
                    <div className="pt-2 border-t border-white/5 flex items-center justify-between">
                      <div className="h-4 w-14 bg-white/5 rounded animate-pulse" />
                      <div className="h-8 w-12 bg-white/5 rounded-lg animate-pulse" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : catalogError ? (
            <div className="py-16 text-center bg-[#121316] rounded-2xl border border-amber-500/25 p-6 space-y-4">
              <div className="w-14 h-14 rounded-full bg-amber-500/10 border border-amber-500/25 mx-auto flex items-center justify-center text-amber-400">
                <AlertTriangle size={24} />
              </div>
              <h3 className="text-lg font-bold text-white">
                {isAr ? 'تعذر تحميل منتجات المتجر' : 'Unable to Load Catalog'}
              </h3>
              <p className="text-xs sm:text-sm text-gray-400 max-w-md mx-auto">
                {catalogError.userMessage}
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => loadShopCatalog(true)}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[#00F0FF] hover:bg-[#33F3FF] text-[#0B0B0F] font-bold text-xs rounded-xl transition-all cursor-pointer"
                >
                  <RefreshCcw size={14} />
                  <span>{isAr ? 'إعادة المحاولة' : 'Retry Loading Catalog'}</span>
                </button>
              </div>
            </div>
          ) : products.length === 0 ? (
            <div className="py-16 text-center bg-[#121316] rounded-2xl border border-white/10 p-6 space-y-4">
              <div className="w-14 h-14 rounded-full bg-white/5 mx-auto flex items-center justify-center text-gray-500">
                <Search size={24} />
              </div>
              <h3 className="text-lg font-bold text-white">
                {isAr ? 'لا توجد منتجات منشورة حالياً' : 'No Published Products Available'}
              </h3>
              <p className="text-xs sm:text-sm text-gray-400 max-w-md mx-auto">
                {isAr
                  ? 'المتجر متصل بنجاح ولكن لا توجد منتجات مفعّلة للعرض العام حالياً.'
                  : 'The store catalog is online, but there are currently no published products visible.'}
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => loadShopCatalog(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-white/10 hover:bg-white/15 text-white font-bold text-xs rounded-xl transition-all cursor-pointer"
                >
                  <RefreshCcw size={13} />
                  <span>{isAr ? 'تحديث' : 'Refresh'}</span>
                </button>
              </div>
            </div>
          ) : filteredProducts.length > 0 ? (
            <div className="product-grid">
              {filteredProducts.map((product) => (
                <ProductCard key={product.id} {...product} />
              ))}
            </div>
          ) : (
            <div className="py-16 text-center bg-[#121316] rounded-2xl border border-white/10 p-6 space-y-4">
              <div className="w-14 h-14 rounded-full bg-white/5 mx-auto flex items-center justify-center text-gray-500">
                <Search size={24} />
              </div>
              <h3 className="text-lg font-bold text-white">
                {t('shop.no_products', 'No products match your active filters')}
              </h3>
              <p className="text-xs sm:text-sm text-gray-400 max-w-md mx-auto">
                {t('search.no_results_desc', 'Try searching with different terms or explore our catalog.')}
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="px-6 py-3 bg-[#00F0FF] hover:bg-[#33F3FF] text-[#0B0B0F] font-bold text-xs rounded-xl transition-all cursor-pointer"
                >
                  {t('shop.reset_filters', 'Reset All Filters')}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Mobile Filters Drawer */}
      <AnimatePresence>
        {isMobileFilterOpen && (
          <div className="fixed inset-0 z-[200] md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileFilterOpen(false)}
              className="fixed inset-0 bg-black/80 backdrop-blur-sm"
            />

            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 260 }}
              className="fixed inset-x-0 bottom-0 max-h-[85dvh] bg-[#121316] border-t border-white/10 rounded-t-3xl flex flex-col shadow-2xl overflow-hidden"
            >
              <div className="p-4 border-b border-white/10 flex items-center justify-between shrink-0 bg-[#0A0B0E]">
                <div className="flex items-center gap-2 font-bold text-sm text-white">
                  <Filter size={16} className="text-[#00F0FF]" />
                  <span>{t('shop.refine_filters', 'Refine Catalog')}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileFilterOpen(false)}
                  aria-label={t('common.close', 'Close filters')}
                  className="w-10 h-10 flex items-center justify-center text-gray-400 hover:text-white rounded-xl hover:bg-white/5"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-6">
                <div className="space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                    {t('shop.platforms', 'Platforms')}
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {platformsList.map((plat) => {
                      const isActive = activePlatform === plat;
                      return (
                        <button
                          key={plat}
                          type="button"
                          onClick={() => updateParam('platform', plat)}
                          className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                            isActive ? 'bg-[#00F0FF] text-[#0B0B0F]' : 'bg-white/5 text-gray-300'
                          }`}
                        >
                          {plat === 'All' ? t('shop.all', 'All') : plat}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5 pt-3 border-t border-white/10">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                    {t('shop.price_range', 'Price Range')} ({t('common.currency', 'EGP')})
                  </h4>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      placeholder={t('shop.min_price', 'Min')}
                      value={minPriceParam}
                      onChange={(e) => updateParam('minPrice', e.target.value)}
                      className="w-1/2 bg-white/5 border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white"
                    />
                    <span className="text-gray-500 font-bold">-</span>
                    <input
                      type="number"
                      placeholder={t('shop.max_price', 'Max')}
                      value={maxPriceParam}
                      onChange={(e) => updateParam('maxPrice', e.target.value)}
                      className="w-1/2 bg-white/5 border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="space-y-4 pt-3 border-t border-white/10">
                  <label className="flex items-center gap-3 text-xs font-bold text-gray-300 select-none">
                    <input
                      type="checkbox"
                      checked={onlyInStockParam}
                      onChange={(e) => updateParam('inStock', e.target.checked ? 'true' : null)}
                      className="w-5 h-5 rounded border-white/20 bg-white/5 text-[#00F0FF]"
                    />
                    <span>{t('shop.in_stock_only', 'In Stock Only')}</span>
                  </label>

                  <label className="flex items-center gap-3 text-xs font-bold text-gray-300 select-none">
                    <input
                      type="checkbox"
                      checked={onlyDiscountedParam}
                      onChange={(e) => updateParam('discounted', e.target.checked ? 'true' : null)}
                      className="w-5 h-5 rounded border-white/20 bg-white/5 text-[#00F0FF]"
                    />
                    <span>{t('shop.on_sale_only', 'Special Offers')}</span>
                  </label>
                </div>
              </div>

              <div className="p-4 border-t border-white/10 bg-[#0A0B0E] flex gap-3 shrink-0">
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="flex-1 min-h-[44px] py-3 bg-white/5 hover:bg-white/10 text-white rounded-xl text-xs font-bold"
                >
                  {t('shop.clear_all', 'Clear All')}
                </button>
                <button
                  type="button"
                  onClick={() => setIsMobileFilterOpen(false)}
                  className="flex-1 min-h-[44px] py-3 bg-[#00F0FF] hover:bg-[#33F3FF] text-[#0B0B0F] rounded-xl text-xs font-black uppercase tracking-wider"
                >
                  {t('shop.apply_filters', 'Apply Filters')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
