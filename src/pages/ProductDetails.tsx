import { useState, useEffect, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { formatPrice } from '../lib/utils';
import {
  Phone,
  ShieldCheck,
  Zap,
  Info,
  ChevronLeft,
  ChevronRight,
  ShoppingCart,
  MessageSquare,
  Heart,
  Check,
  Plus,
  Minus,
  Monitor,
  Gamepad2,
  Layers,
  AlertTriangle,
  Maximize2,
  X,
  RefreshCcw,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../App';
import { useLanguage } from '../contexts/LanguageContext';
import ReviewSection from '../components/ReviewSection';
import { ProductImage } from '../components/ProductImage';
import ProductCarousel from '../components/ProductCarousel';
import { normalizeProductConfig, NormalizedProductStructure, sanitizeProductForPublicCatalog } from '../lib/productNormalizer';
import { apiService, CatalogLoadError } from '../lib/apiService';
import { normalizeImageUrl } from '../lib/imageUtils';

export default function ProductDetails() {
  const { id } = useParams();
  const { wishlist, toggleWishlist, addToCart, cart, storeSettings } = useAuth();
  const { t, language, isRTL } = useLanguage();
  const isAr = language === 'ar';

  const [product, setProduct] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<CatalogLoadError | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [isAdded, setIsAdded] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [activeMediaUrl, setActiveMediaUrl] = useState<string>('');
  const [backdropError, setBackdropError] = useState(false);
  const [lightboxError, setLightboxError] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [relatedProducts, setRelatedProducts] = useState<any[]>([]);

  const normalized: NormalizedProductStructure = useMemo(() => {
    return normalizeProductConfig(product);
  }, [product]);

  const [selectedPlatform, setSelectedPlatform] = useState<'PlayStation' | 'PC' | 'Xbox'>('PlayStation');
  const [selectedPSGen, setSelectedPSGen] = useState<'PS5' | 'PS4'>('PS5');
  const [selectedPSType, setSelectedPSType] = useState<'Primary' | 'Secondary'>('Primary');
  const [selectedPCEditionId, setSelectedPCEditionId] = useState<string>('');
  const [selectedXboxEditionId, setSelectedXboxEditionId] = useState<string>('');
  const [selectedPackageId, setSelectedPackageId] = useState<string>('');
  const [selectedSubPlanId, setSelectedSubPlanId] = useState<string>('');

  // Gallery images list (main cover + unique valid galleryImages, normalized)
  const galleryList = useMemo(() => {
    if (!product) return [];
    const candidates = [
      normalizeImageUrl(product.imageUrl),
      ...(Array.isArray(product.galleryImages)
        ? product.galleryImages.map((u: unknown) => (typeof u === 'string' ? normalizeImageUrl(u) : ''))
        : []),
    ].filter(Boolean);
    return Array.from(new Set(candidates));
  }, [product]);

  const activeMediaIndex = Math.max(
    0,
    galleryList.findIndex((u) => u === (activeMediaUrl || normalizeImageUrl(product?.imageUrl)))
  );

  // Synchronize initial selections when product changes (prefer enabled AND in-stock variants)
  useEffect(() => {
    if (!product) return;
    setBackdropError(false);
    setLightboxError(false);
    setActiveMediaUrl(normalizeImageUrl(product.imageUrl));

    const ps = normalized.gameConfig.playstation;
    const hasAvailablePS =
      ps.enabled &&
      ((ps.ps5.enabled && ((ps.ps5.primary.enabled && ps.ps5.primary.inStock) || (ps.ps5.secondary.enabled && ps.ps5.secondary.inStock))) ||
       (ps.ps4.enabled && ((ps.ps4.primary.enabled && ps.ps4.primary.inStock) || (ps.ps4.secondary.enabled && ps.ps4.secondary.inStock))));
    const hasAvailablePC = normalized.gameConfig.pc.enabled && normalized.gameConfig.pc.editions.some((e) => e.inStock);
    const hasAvailableXbox = normalized.gameConfig.xbox.enabled && normalized.gameConfig.xbox.editions.some((e) => e.inStock);

    if (normalized.activePlatforms.length > 0) {
      let initialPlat = normalized.activePlatforms[0];
      if (normalized.activePlatforms.includes('PlayStation') && hasAvailablePS) {
        initialPlat = 'PlayStation';
      } else if (normalized.activePlatforms.includes('PC') && hasAvailablePC) {
        initialPlat = 'PC';
      } else if (normalized.activePlatforms.includes('Xbox') && hasAvailableXbox) {
        initialPlat = 'Xbox';
      }
      setSelectedPlatform(initialPlat);
    }

    if (ps.enabled) {
      if (ps.ps5.enabled && ((ps.ps5.primary.enabled && ps.ps5.primary.inStock) || (ps.ps5.secondary.enabled && ps.ps5.secondary.inStock) || !ps.ps4.enabled)) {
        setSelectedPSGen('PS5');
        setSelectedPSType(
          ps.ps5.primary.enabled && (ps.ps5.primary.inStock || !ps.ps5.secondary.enabled || !ps.ps5.secondary.inStock)
            ? 'Primary'
            : 'Secondary'
        );
      } else if (ps.ps4.enabled) {
        setSelectedPSGen('PS4');
        setSelectedPSType(
          ps.ps4.primary.enabled && (ps.ps4.primary.inStock || !ps.ps4.secondary.enabled || !ps.ps4.secondary.inStock)
            ? 'Primary'
            : 'Secondary'
        );
      }
    }

    if (normalized.gameConfig.pc.enabled && normalized.gameConfig.pc.editions.length > 0) {
      const firstAvail = normalized.gameConfig.pc.editions.find((e) => e.inStock) || normalized.gameConfig.pc.editions[0];
      setSelectedPCEditionId(firstAvail.id);
    }

    if (normalized.gameConfig.xbox.enabled && normalized.gameConfig.xbox.editions.length > 0) {
      const firstAvail = normalized.gameConfig.xbox.editions.find((e) => e.inStock) || normalized.gameConfig.xbox.editions[0];
      setSelectedXboxEditionId(firstAvail.id);
    }

    if (normalized.topUpPackages.length > 0) {
      const firstAvail = normalized.topUpPackages.find((p) => p.inStock) || normalized.topUpPackages[0];
      setSelectedPackageId(firstAvail.id);
    }

    if (normalized.subscriptionPlans.length > 0) {
      const firstAvail = normalized.subscriptionPlans.find((s) => s.inStock) || normalized.subscriptionPlans[0];
      setSelectedSubPlanId(firstAvail.id);
    }
  }, [product, normalized]);

  // Fetch sanitized product & related products from public catalog API (no numeric stock exposed)
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    let cancelled = false;
    const fetchProduct = async () => {
      if (!id) return;
      setLoading(true);
      setLoadError(null);
      try {
        const prodData = await apiService.getCatalogProduct(id);
        if (cancelled) return;
        setProduct(prodData);

        if (prodData) {
          try {
            const allActive = (await apiService.getCatalogProducts()).filter((p) => p.id !== id);
            if (cancelled) return;
            const sameCategory = allActive.filter(
              (p) => (p.category || '').toLowerCase() === ((prodData as any).category || '').toLowerCase()
            );
            const merged = [...sameCategory, ...allActive.filter((p) => !sameCategory.some((sc) => sc.id === p.id))];
            setRelatedProducts(merged.slice(0, 12));
          } catch (_) {
            if (!cancelled) setRelatedProducts([]);
          }
        }
      } catch (error: any) {
        console.error('Error fetching product:', error);
        if (!cancelled) {
          setProduct(null);
          setLoadError(
            error instanceof CatalogLoadError
              ? error
              : new CatalogLoadError({
                  category: 'UNEXPECTED_ERROR',
                  code: 'pdp_fetch_failed',
                  message: error?.message || String(error),
                  userMessage: isAr
                    ? 'تعذر تحميل تفاصيل المنتج حالياً. يرجى المحاولة مرة أخرى.'
                    : 'Unable to load product details right now. Please try again.',
                })
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchProduct();
    return () => {
      cancelled = true;
    };
  }, [id, retryTick, isAr]);

  // Keyboard close for lightbox
  useEffect(() => {
    if (!isLightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isLightboxOpen]);

  // CURRENT ACTIVE VARIANT RESOLUTION (Boolean availability only for storefront)
  const activeVariant = useMemo(() => {
    const isGlobalOutOfStock = product?.stockStatus === 'Out of Stock';

    if (normalized.categoryType === 'Hardware') {
      const inStock = !isGlobalOutOfStock && normalized.hardwareConfig.inStock;
      return {
        key: 'HARDWARE',
        label: 'Hardware Unit',
        platform: 'Hardware',
        price: normalized.hardwareConfig.price,
        inStock,
      };
    }

    if (normalized.categoryType === 'Top Up' || normalized.categoryType === 'Gift Cards') {
      const pkg = normalized.topUpPackages.find((p) => p.id === selectedPackageId) || normalized.topUpPackages[0];
      const inStock = !isGlobalOutOfStock && Boolean(pkg?.inStock);
      return {
        key: `PKG-${pkg?.id || 'default'}`,
        label: pkg?.name || 'Denomination Package',
        platform: normalized.categoryType,
        price: pkg?.price || product?.price || 0,
        inStock,
      };
    }

    if (normalized.categoryType === 'Subscription') {
      const plan = normalized.subscriptionPlans.find((s) => s.id === selectedSubPlanId) || normalized.subscriptionPlans[0];
      const inStock = !isGlobalOutOfStock && Boolean(plan?.inStock);
      return {
        key: `SUB-${plan?.id || 'default'}`,
        label: plan?.name || `${plan?.duration || '12 Months'} Plan`,
        platform: 'Subscription',
        price: plan?.price || product?.price || 0,
        inStock,
      };
    }

    if (selectedPlatform === 'PC') {
      const edition =
        normalized.gameConfig.pc.editions.find((e) => e.id === selectedPCEditionId) || normalized.gameConfig.pc.editions[0];
      const inStock = !isGlobalOutOfStock && normalized.gameConfig.pc.enabled && Boolean(edition?.inStock);
      return {
        key: `PC-${edition?.id || 'std'}`,
        label: `PC ${edition?.name || 'Standard Edition'}`,
        platform: 'PC',
        price: edition?.price || product?.price || 0,
        inStock,
      };
    }

    if (selectedPlatform === 'Xbox') {
      const edition =
        normalized.gameConfig.xbox.editions.find((e) => e.id === selectedXboxEditionId) || normalized.gameConfig.xbox.editions[0];
      const inStock = !isGlobalOutOfStock && normalized.gameConfig.xbox.enabled && Boolean(edition?.inStock);
      return {
        key: `XBOX-${edition?.id || 'std'}`,
        label: `Xbox ${edition?.name || 'Standard Edition'}`,
        platform: 'Xbox',
        price: edition?.price || product?.price || 0,
        inStock,
      };
    }

    const ps = normalized.gameConfig.playstation;
    const genConfig = selectedPSGen === 'PS5' ? ps.ps5 : ps.ps4;
    const typeConfig = selectedPSType === 'Primary' ? genConfig.primary : genConfig.secondary;
    const inStock = !isGlobalOutOfStock && ps.enabled && genConfig.enabled && typeConfig.enabled && typeConfig.inStock;

    return {
      key: `PS-${selectedPSGen}-${selectedPSType.toUpperCase()}`,
      label: `PlayStation ${selectedPSGen} ${selectedPSType} Slot`,
      platform: `PS${selectedPSGen === 'PS5' ? '5' : '4'}`,
      price: typeConfig.price,
      inStock,
    };
  }, [
    normalized,
    selectedPlatform,
    selectedPSGen,
    selectedPSType,
    selectedPCEditionId,
    selectedXboxEditionId,
    selectedPackageId,
    selectedSubPlanId,
    product,
  ]);

  const MAX_ORDER_QTY = 20;
  const currentPrice = activeVariant.price;
  const currentDiscount = product?.discount || 0;
  const applyVariantDiscount = (rawPrice: number) =>
    currentDiscount > 0 ? Math.round(rawPrice * (1 - currentDiscount / 100)) : rawPrice;
  const finalPrice = applyVariantDiscount(currentPrice);

  useEffect(() => {
    if (!activeVariant.inStock) {
      setQuantity(0);
    } else if (quantity === 0) {
      setQuantity(1);
    } else if (quantity > MAX_ORDER_QTY) {
      setQuantity(MAX_ORDER_QTY);
    }
  }, [activeVariant.inStock, quantity]);

  const cartItemId = `${id}-${activeVariant.key}`;
  const isInCart = cart.some(
    (item) => item.id === cartItemId || (normalized.categoryType === 'Hardware' && item.baseProductId === id)
  );
  const isWishlisted = wishlist.includes(id || '');

  const handleAddToCart = () => {
    if (!product || !activeVariant.inStock) return;

    const cleanBase = sanitizeProductForPublicCatalog(product);
    const itemToCart = {
      ...cleanBase,
      id: normalized.categoryType === 'Hardware' ? product.id : cartItemId,
      baseProductId: product.id,
      selectedSlotType: activeVariant.key,
      selectedVersion: activeVariant.label,
      selectedPlatform: activeVariant.platform,
      price: currentPrice,
      discount: currentDiscount,
    };

    addToCart(itemToCart, Math.max(1, Math.min(quantity || 1, MAX_ORDER_QTY)));
    setIsAdded(true);
    setTimeout(() => setIsAdded(false), 2000);
  };

  const whatsappMessage = encodeURIComponent(
    `Hello ZeroLag Store, I would like to inquire about ${product?.name} (${activeVariant.label}) at ${formatPrice(finalPrice)}.`
  );
  const whatsappNumber = storeSettings?.whatsApp || '01114763125';
  const whatsappUrl = `https://wa.me/20${whatsappNumber.replace(/^0/, '')}?text=${whatsappMessage}`;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0B0F] flex items-center justify-center">
        <div className="w-11 h-11 border-2 border-[#00F0FF] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-[70vh] bg-[#0B0B0F] flex flex-col items-center justify-center text-white p-6 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-400 flex items-center justify-center">
          <AlertTriangle size={22} />
        </div>
        <h1 className="text-2xl font-black uppercase">
          {isAr ? 'تعذر تحميل المنتج' : 'Unable to Load Product'}
        </h1>
        <p className="text-sm text-gray-400 max-w-md">{loadError.userMessage}</p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setRetryTick((c) => c + 1)}
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#00F0FF] text-[#0B0B0F] font-black rounded-xl text-xs uppercase tracking-wider cursor-pointer"
          >
            <RefreshCcw size={14} />
            <span>{isAr ? 'إعادة المحاولة' : 'Try Again'}</span>
          </button>
          <Link
            to="/shop"
            className="px-6 py-3 bg-white/10 hover:bg-white/15 text-white font-bold rounded-xl text-xs uppercase tracking-wider"
          >
            {isAr ? 'العودة إلى المتجر' : 'Return to Store'}
          </Link>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-[70vh] bg-[#0B0B0F] flex flex-col items-center justify-center text-white p-6 text-center space-y-4">
        <h1 className="text-2xl font-black uppercase">
          {isAr ? 'المنتج غير موجود' : 'Product Not Found'}
        </h1>
        <p className="text-sm text-gray-400 max-w-md">
          {isAr
            ? 'المنتج الذي تبحث عنه غير متاح حالياً في المتجر.'
            : 'The item you are looking for is unavailable or has been removed.'}
        </p>
        <Link
          to="/shop"
          className="px-6 py-3 bg-[#00F0FF] text-[#0B0B0F] font-black rounded-xl text-xs uppercase tracking-wider"
        >
          {isAr ? 'العودة إلى المتجر' : 'Return to Store'}
        </Link>
      </div>
    );
  }

  const displayName = isAr && product.nameAr ? product.nameAr : product.name;
  const isHardware = normalized.categoryType === 'Hardware';
  const isViewingGalleryScreenshot = activeMediaIndex > 0;
  const normalizedCoverUrl = normalizeImageUrl(product.imageUrl);
  const activeSrc = normalizeImageUrl(activeMediaUrl) || normalizedCoverUrl;

  return (
    <div className="min-h-screen bg-[#0B0B0F] text-white pb-24 lg:pb-16">
      {/* 1. ATMOSPHERIC BACKDROP HEADER & BREADCRUMB */}
      <div className="relative overflow-hidden border-b border-white/10 bg-[#0D0E14]">
        {normalizedCoverUrl && !backdropError && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            <img
              src={normalizedCoverUrl}
              alt=""
              referrerPolicy="no-referrer"
              onLoad={(e) => {
                if (e.currentTarget.naturalWidth <= 2 || e.currentTarget.naturalHeight <= 2) {
                  setBackdropError(true);
                }
              }}
              onError={() => setBackdropError(true)}
              className="w-full h-full object-cover object-center opacity-20 blur-2xl scale-110"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0F]/60 via-[#0B0B0F]/75 to-[#0B0B0F]" />
          </div>
        )}

        <div className="zl-container relative z-10 py-4 sm:py-5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-gray-400 min-w-0 flex-wrap">
            <Link to="/" className="hover:text-[#00F0FF] transition-colors font-semibold">
              {isAr ? 'الرئيسية' : 'Home'}
            </Link>
            <span className="text-gray-600">/</span>
            <Link to="/shop" className="hover:text-[#00F0FF] transition-colors font-semibold">
              {isAr ? 'المتجر' : 'Shop'}
            </Link>
            {product.category && (
              <>
                <span className="text-gray-600">/</span>
                <Link
                  to={`/shop?category=${encodeURIComponent(product.category)}`}
                  className="hover:text-[#00F0FF] transition-colors font-semibold truncate"
                >
                  {product.category}
                </Link>
              </>
            )}
            <span className="text-gray-600">/</span>
            <span className="text-white font-bold truncate max-w-[200px] sm:max-w-xs">{displayName}</span>
          </nav>

          <Link
            to="/shop"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-300 hover:text-[#00F0FF] transition-colors shrink-0"
          >
            <ChevronLeft size={15} className={isRTL ? 'rotate-180' : ''} />
            <span>{t('common.back', isAr ? 'العودة للمتجر' : 'Back to Shop')}</span>
          </Link>
        </div>
      </div>

      {/* MAIN CONTENT BODY */}
      <div className="zl-container pt-6 sm:pt-8 space-y-12 lg:space-y-16">
        {/* 2. TOP COMMERCIAL FOLD: MEDIA GALLERY + PURCHASE CONFIGURATOR */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 xl:gap-12 items-start">
          {/* LEFT MEDIA SHOWCASE (5 cols) */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="lg:col-span-5 space-y-4 lg:sticky lg:top-24 min-w-0"
          >
            <div
              className={`relative bg-[#0A0B0E] rounded-2xl sm:rounded-3xl border border-white/10 shadow-2xl overflow-hidden group ${
                isViewingGalleryScreenshot
                  ? 'w-full'
                  : 'w-full max-w-[380px] sm:max-w-[420px] mx-auto'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  if (activeSrc) {
                    setLightboxError(false);
                    setIsLightboxOpen(true);
                  }
                }}
                aria-label={isAr ? 'تكبير الصورة' : 'Zoom artwork'}
                className="block w-full text-start cursor-zoom-in"
              >
                <ProductImage
                  src={activeSrc}
                  alt={displayName}
                  role={isViewingGalleryScreenshot ? 'screenshot' : isHardware ? 'logo' : 'cover'}
                  fit="contain"
                  priority
                  aspectRatio={
                    isViewingGalleryScreenshot
                      ? 'aspect-video w-full'
                      : isHardware
                      ? 'aspect-[4/3] w-full'
                      : 'aspect-[2/3] w-full'
                  }
                  paddingClassName={isViewingGalleryScreenshot || isHardware ? 'p-2 sm:p-4' : 'p-1.5 sm:p-2'}
                  fallbackLabel={displayName}
                />
              </button>

              {/* Discount badge */}
              {currentDiscount > 0 && (
                <div className="absolute top-3.5 start-3.5 sm:top-4 sm:start-4 bg-[#00F0FF] text-[#0B0B0F] px-3 py-1 rounded-lg font-black uppercase tracking-tight shadow-lg text-xs z-20 pointer-events-none">
                  -{currentDiscount}%
                </div>
              )}

              {/* Stock Status + Lightbox hint (boolean only for customers) */}
              <div className="absolute top-3.5 end-3.5 sm:top-4 sm:end-4 z-20 flex items-center gap-2">
                <span
                  className={`px-3 py-1 rounded-full text-[11px] font-bold border backdrop-blur-md pointer-events-none ${
                    activeVariant.inStock
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : 'bg-red-500/15 text-red-400 border-red-500/30'
                  }`}
                >
                  {activeVariant.inStock
                    ? t('product.in_stock', isAr ? 'متوفر' : 'In Stock')
                    : t('product.out_of_stock', isAr ? 'غير متوفر' : 'Out of Stock')}
                </span>
                {activeSrc && (
                  <button
                    type="button"
                    onClick={() => {
                      setLightboxError(false);
                      setIsLightboxOpen(true);
                    }}
                    aria-label={isAr ? 'عرض بالحجم الكامل' : 'Expand image'}
                    className="w-8 h-8 rounded-lg bg-[#0B0B0F]/80 border border-white/15 text-white hover:text-[#00F0FF] flex items-center justify-center backdrop-blur-md transition-colors"
                  >
                    <Maximize2 size={14} />
                  </button>
                )}
              </div>
            </div>

            {/* Thumbnail Strip */}
            {galleryList.length > 1 && (
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5 max-w-[420px] mx-auto w-full">
                {galleryList.map((imgUrl, idx) => {
                  const isActiveThumb = activeSrc === imgUrl;
                  return (
                    <button
                      key={`${idx}-${imgUrl}`}
                      type="button"
                      onClick={() => {
                        setLightboxError(false);
                        setActiveMediaUrl(imgUrl);
                      }}
                      aria-label={`View media ${idx + 1}`}
                      className={`rounded-xl overflow-hidden border transition-all bg-[#0A0B0E] cursor-pointer ${
                        isActiveThumb
                          ? 'border-[#00F0FF] ring-2 ring-[#00F0FF]/40'
                          : 'border-white/10 hover:border-white/30 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <ProductImage
                        src={imgUrl}
                        alt={`${displayName} preview ${idx + 1}`}
                        role={idx === 0 && !isHardware ? 'cover' : 'screenshot'}
                        fit="contain"
                        compact
                        aspectRatio="aspect-[4/3] w-full"
                        paddingClassName="p-1"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </motion.div>

          {/* RIGHT CONFIGURATION & PURCHASE CONTROLS (7 cols) */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="lg:col-span-7 flex flex-col space-y-6 min-w-0 text-start"
          >
            {/* Header / Taxonomy & Pricing Hero */}
            <div className="space-y-3 border-b border-white/10 pb-6">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-3 py-1 bg-[#00F0FF]/10 border border-[#00F0FF]/25 rounded-full font-bold text-[#00F0FF]">
                  {product.category || 'Digital Game'}
                </span>
                {product.platform && (
                  <span className="px-3 py-1 bg-white/5 border border-white/10 rounded-full font-semibold text-gray-300">
                    {product.platform}
                  </span>
                )}
                {product.genre && (
                  <span className="px-3 py-1 bg-white/5 border border-white/10 rounded-full font-semibold text-gray-400">
                    {product.genre}
                  </span>
                )}
                {product.subcategory && (
                  <span className="px-3 py-1 bg-[#6C5CE7]/15 border border-[#6C5CE7]/30 rounded-full font-semibold text-purple-300">
                    {product.subcategory}
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-4xl lg:text-[42px] font-black tracking-tight leading-tight text-white">
                {displayName}
              </h1>

              {/* Live Price Display */}
              <div className="flex flex-wrap items-baseline gap-3 pt-1">
                <span className="text-3xl sm:text-4xl font-black text-[#00F0FF] font-mono tabular-nums">
                  {formatPrice(finalPrice)}
                </span>
                {currentDiscount > 0 && (
                  <>
                    <span className="text-base sm:text-lg text-gray-500 line-through font-mono tabular-nums">
                      {formatPrice(currentPrice)}
                    </span>
                    <span className="px-2 py-0.5 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 rounded-md text-xs font-bold">
                      {isAr ? `وفر ${currentDiscount}%` : `Save ${currentDiscount}%`}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* ========================================================================= */}
            {/* 1. GAME CATEGORY CONFIGURABLE PLATFORM & VARIANT SELECTOR */}
            {/* ========================================================================= */}
            {normalized.categoryType === 'Game' && (
              <div className="space-y-5 bg-[#121316] border border-white/10 rounded-2xl p-4 sm:p-6">
                {normalized.activePlatforms.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#00F0FF] flex items-center gap-1.5">
                        <Gamepad2 size={14} /> {isAr ? 'اختر المنصة' : 'Select Platform'}
                      </span>
                      <span className="text-xs text-gray-400">
                        {normalized.activePlatforms.length}{' '}
                        {isAr ? 'متاحة' : `Platform${normalized.activePlatforms.length > 1 ? 's' : ''}`}
                      </span>
                    </div>

                    <div className="flex flex-wrap sm:grid sm:grid-cols-3 gap-2">
                      {normalized.activePlatforms.map((plat) => {
                        const isPlatSelected = selectedPlatform === plat;
                        return (
                          <button
                            key={plat}
                            type="button"
                            onClick={() => setSelectedPlatform(plat)}
                            className={`flex-1 min-w-[96px] py-2.5 px-3 rounded-xl border text-center font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 ${
                              isPlatSelected
                                ? 'bg-[#00F0FF] text-[#0B0B0F] border-[#00F0FF] shadow-md'
                                : 'bg-white/5 border-white/10 text-gray-300 hover:bg-white/10 hover:text-white'
                            }`}
                          >
                            {plat === 'PC' ? (
                              <Monitor size={14} className="shrink-0" />
                            ) : (
                              <Gamepad2 size={14} className="shrink-0" />
                            )}
                            <span>{plat}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* PLAYSTATION CONFIGURATION */}
                {selectedPlatform === 'PlayStation' && normalized.gameConfig.playstation.enabled && (
                  <div className="space-y-5 pt-4 border-t border-white/10">
                    {normalized.gameConfig.playstation.ps5.enabled && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-white">
                            PlayStation 5 (PS5)
                          </span>
                          <span className="text-[11px] font-mono text-gray-400">PS5 Native</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {normalized.gameConfig.playstation.ps5.primary.enabled && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPSGen('PS5');
                                setSelectedPSType('Primary');
                              }}
                              className={`p-3.5 rounded-xl border text-start transition-all flex flex-col justify-between ${
                                selectedPSGen === 'PS5' && selectedPSType === 'Primary'
                                  ? 'bg-[#00F0FF]/12 border-[#00F0FF] ring-1 ring-[#00F0FF]'
                                  : 'bg-white/5 border-white/10 hover:bg-white/10'
                              }`}
                            >
                              <div className="flex items-start justify-between w-full mb-1">
                                <div>
                                  <div className="text-xs font-black uppercase text-white">PS5 Primary</div>
                                  <div className="text-[11px] text-gray-400">
                                    {isAr ? 'العب من حسابك الشخصي' : 'Play on your personal profile'}
                                  </div>
                                </div>
                                <div
                                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                    selectedPSGen === 'PS5' && selectedPSType === 'Primary'
                                      ? 'border-[#00F0FF]'
                                      : 'border-white/25'
                                  }`}
                                >
                                  {selectedPSGen === 'PS5' && selectedPSType === 'Primary' && (
                                    <div className="w-2 h-2 bg-[#00F0FF] rounded-full" />
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/5">
                                <span className="text-sm font-black font-mono text-[#00F0FF] tabular-nums">
                                  {formatPrice(applyVariantDiscount(normalized.gameConfig.playstation.ps5.primary.price))}
                                </span>
                                <span
                                  className={`text-[11px] font-bold ${
                                    normalized.gameConfig.playstation.ps5.primary.inStock
                                      ? 'text-emerald-400'
                                      : 'text-red-400'
                                  }`}
                                >
                                  {normalized.gameConfig.playstation.ps5.primary.inStock
                                    ? t('product.in_stock', isAr ? 'متوفر' : 'In Stock')
                                    : t('product.out_of_stock', isAr ? 'نفذت الكمية' : 'Out of Stock')}
                                </span>
                              </div>
                            </button>
                          )}

                          {normalized.gameConfig.playstation.ps5.secondary.enabled && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPSGen('PS5');
                                setSelectedPSType('Secondary');
                              }}
                              className={`p-3.5 rounded-xl border text-start transition-all flex flex-col justify-between ${
                                selectedPSGen === 'PS5' && selectedPSType === 'Secondary'
                                  ? 'bg-[#00F0FF]/12 border-[#00F0FF] ring-1 ring-[#00F0FF]'
                                  : 'bg-white/5 border-white/10 hover:bg-white/10'
                              }`}
                            >
                              <div className="flex items-start justify-between w-full mb-1">
                                <div>
                                  <div className="text-xs font-black uppercase text-white">PS5 Secondary</div>
                                  <div className="text-[11px] text-gray-400">
                                    {isAr ? 'العب مباشرة من حساب اللعبة' : 'Play directly on game account'}
                                  </div>
                                </div>
                                <div
                                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                    selectedPSGen === 'PS5' && selectedPSType === 'Secondary'
                                      ? 'border-[#00F0FF]'
                                      : 'border-white/25'
                                  }`}
                                >
                                  {selectedPSGen === 'PS5' && selectedPSType === 'Secondary' && (
                                    <div className="w-2 h-2 bg-[#00F0FF] rounded-full" />
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/5">
                                <span className="text-sm font-black font-mono text-[#00F0FF] tabular-nums">
                                  {formatPrice(applyVariantDiscount(normalized.gameConfig.playstation.ps5.secondary.price))}
                                </span>
                                <span
                                  className={`text-[11px] font-bold ${
                                    normalized.gameConfig.playstation.ps5.secondary.inStock
                                      ? 'text-emerald-400'
                                      : 'text-red-400'
                                  }`}
                                >
                                  {normalized.gameConfig.playstation.ps5.secondary.inStock
                                    ? t('product.in_stock', isAr ? 'متوفر' : 'In Stock')
                                    : t('product.out_of_stock', isAr ? 'نفذت الكمية' : 'Out of Stock')}
                                </span>
                              </div>
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {normalized.gameConfig.playstation.ps4.enabled && (
                      <div className="space-y-2.5 pt-3 border-t border-white/10">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-white">
                            PlayStation 4 (PS4)
                          </span>
                          <span className="text-[11px] font-mono text-gray-400">PS4 & PS4 Pro</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {normalized.gameConfig.playstation.ps4.primary.enabled && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPSGen('PS4');
                                setSelectedPSType('Primary');
                              }}
                              className={`p-3.5 rounded-xl border text-start transition-all flex flex-col justify-between ${
                                selectedPSGen === 'PS4' && selectedPSType === 'Primary'
                                  ? 'bg-[#00F0FF]/12 border-[#00F0FF] ring-1 ring-[#00F0FF]'
                                  : 'bg-white/5 border-white/10 hover:bg-white/10'
                              }`}
                            >
                              <div className="flex items-start justify-between w-full mb-1">
                                <div>
                                  <div className="text-xs font-black uppercase text-white">PS4 Primary</div>
                                  <div className="text-[11px] text-gray-400">
                                    {isAr ? 'العب من حسابك الشخصي' : 'Play on your personal PS4 profile'}
                                  </div>
                                </div>
                                <div
                                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                    selectedPSGen === 'PS4' && selectedPSType === 'Primary'
                                      ? 'border-[#00F0FF]'
                                      : 'border-white/25'
                                  }`}
                                >
                                  {selectedPSGen === 'PS4' && selectedPSType === 'Primary' && (
                                    <div className="w-2 h-2 bg-[#00F0FF] rounded-full" />
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/5">
                                <span className="text-sm font-black font-mono text-[#00F0FF] tabular-nums">
                                  {formatPrice(applyVariantDiscount(normalized.gameConfig.playstation.ps4.primary.price))}
                                </span>
                                <span
                                  className={`text-[11px] font-bold ${
                                    normalized.gameConfig.playstation.ps4.primary.inStock
                                      ? 'text-emerald-400'
                                      : 'text-red-400'
                                  }`}
                                >
                                  {normalized.gameConfig.playstation.ps4.primary.inStock
                                    ? t('product.in_stock', isAr ? 'متوفر' : 'In Stock')
                                    : t('product.out_of_stock', isAr ? 'نفذت الكمية' : 'Out of Stock')}
                                </span>
                              </div>
                            </button>
                          )}

                          {normalized.gameConfig.playstation.ps4.secondary.enabled && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPSGen('PS4');
                                setSelectedPSType('Secondary');
                              }}
                              className={`p-3.5 rounded-xl border text-start transition-all flex flex-col justify-between ${
                                selectedPSGen === 'PS4' && selectedPSType === 'Secondary'
                                  ? 'bg-[#00F0FF]/12 border-[#00F0FF] ring-1 ring-[#00F0FF]'
                                  : 'bg-white/5 border-white/10 hover:bg-white/10'
                              }`}
                            >
                              <div className="flex items-start justify-between w-full mb-1">
                                <div>
                                  <div className="text-xs font-black uppercase text-white">PS4 Secondary</div>
                                  <div className="text-[11px] text-gray-400">
                                    {isAr ? 'العب مباشرة من حساب اللعبة' : 'Play directly on account profile'}
                                  </div>
                                </div>
                                <div
                                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                    selectedPSGen === 'PS4' && selectedPSType === 'Secondary'
                                      ? 'border-[#00F0FF]'
                                      : 'border-white/25'
                                  }`}
                                >
                                  {selectedPSGen === 'PS4' && selectedPSType === 'Secondary' && (
                                    <div className="w-2 h-2 bg-[#00F0FF] rounded-full" />
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/5">
                                <span className="text-sm font-black font-mono text-[#00F0FF] tabular-nums">
                                  {formatPrice(applyVariantDiscount(normalized.gameConfig.playstation.ps4.secondary.price))}
                                </span>
                                <span
                                  className={`text-[11px] font-bold ${
                                    normalized.gameConfig.playstation.ps4.secondary.inStock
                                      ? 'text-emerald-400'
                                      : 'text-red-400'
                                  }`}
                                >
                                  {normalized.gameConfig.playstation.ps4.secondary.inStock
                                    ? t('product.in_stock', isAr ? 'متوفر' : 'In Stock')
                                    : t('product.out_of_stock', isAr ? 'نفذت الكمية' : 'Out of Stock')}
                                </span>
                              </div>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* PC EDITIONS */}
                {selectedPlatform === 'PC' && normalized.gameConfig.pc.enabled && (
                  <div className="space-y-3 pt-4 border-t border-white/10">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#00F0FF] flex items-center gap-1.5">
                        <Monitor size={14} /> {isAr ? 'نسخ الكمبيوتر المتاحة' : 'Available PC Editions'}
                      </span>
                      <span className="text-[11px] font-mono text-gray-400">Steam / Epic / Digital Key</span>
                    </div>

                    <div className="space-y-2">
                      {normalized.gameConfig.pc.editions.map((edition) => {
                        const isEdSelected = selectedPCEditionId === edition.id;
                        const edPrice = edition.price || product.price || 0;
                        const edFinal = applyVariantDiscount(edPrice);
                        const inStock = edition.inStock;

                        return (
                          <button
                            key={edition.id}
                            type="button"
                            onClick={() => setSelectedPCEditionId(edition.id)}
                            className={`w-full p-3.5 rounded-xl border text-start transition-all flex flex-wrap items-center justify-between gap-3 ${
                              isEdSelected
                                ? 'bg-[#00F0FF]/12 border-[#00F0FF] ring-1 ring-[#00F0FF]'
                                : 'bg-white/5 border-white/10 hover:bg-white/10'
                            }`}
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-black uppercase text-white">{edition.name}</span>
                                {edition.type && (
                                  <span className="px-2 py-0.5 bg-cyan-500/20 text-cyan-300 text-[10px] font-bold rounded">
                                    {edition.type}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-gray-400 font-mono">
                                Region: {edition.region || 'Global'} &bull; Instant Delivery
                              </div>
                            </div>

                            <div className="text-end space-y-0.5">
                              <div className="text-sm font-black font-mono text-[#00F0FF] tabular-nums">
                                {formatPrice(edFinal)}
                              </div>
                              <span
                                className={`text-[11px] font-bold block ${
                                  inStock ? 'text-emerald-400' : 'text-red-400'
                                }`}
                              >
                                {inStock
                                  ? t('product.in_stock', isAr ? 'متوفر' : 'In Stock')
                                  : t('product.out_of_stock', isAr ? 'نفذت الكمية' : 'Out of Stock')}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* XBOX EDITIONS */}
                {selectedPlatform === 'Xbox' && normalized.gameConfig.xbox.enabled && (
                  <div className="space-y-3 pt-4 border-t border-white/10">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#00F0FF] flex items-center gap-1.5">
                        <Gamepad2 size={14} /> {isAr ? 'نسخ Xbox المتاحة' : 'Available Xbox Editions'}
                      </span>
                      <span className="text-[11px] font-mono text-gray-400">Series X/S & One</span>
                    </div>

                    <div className="space-y-2">
                      {normalized.gameConfig.xbox.editions.map((edition) => {
                        const isEdSelected = selectedXboxEditionId === edition.id;
                        const edPrice = edition.price || product.price || 0;
                        const edFinal = applyVariantDiscount(edPrice);
                        const inStock = edition.inStock;

                        return (
                          <button
                            key={edition.id}
                            type="button"
                            onClick={() => setSelectedXboxEditionId(edition.id)}
                            className={`w-full p-3.5 rounded-xl border text-start transition-all flex flex-wrap items-center justify-between gap-3 ${
                              isEdSelected
                                ? 'bg-[#00F0FF]/12 border-[#00F0FF] ring-1 ring-[#00F0FF]'
                                : 'bg-white/5 border-white/10 hover:bg-white/10'
                            }`}
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-black uppercase text-white">{edition.name}</span>
                                {edition.generation && (
                                  <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 text-[10px] font-bold rounded">
                                    {edition.generation}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-gray-400 font-mono">Xbox Live / Digital License</div>
                            </div>

                            <div className="text-end space-y-0.5">
                              <div className="text-sm font-black font-mono text-[#00F0FF] tabular-nums">
                                {formatPrice(edFinal)}
                              </div>
                              <span
                                className={`text-[11px] font-bold block ${
                                  inStock ? 'text-emerald-400' : 'text-red-400'
                                }`}
                              >
                                {inStock
                                  ? t('product.in_stock', isAr ? 'متوفر' : 'In Stock')
                                  : t('product.out_of_stock', isAr ? 'نفذت الكمية' : 'Out of Stock')}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 2. TOP UP & GIFT CARDS DENOMINATIONS */}
            {(normalized.categoryType === 'Top Up' || normalized.categoryType === 'Gift Cards') && (
              <div className="space-y-4 bg-[#121316] border border-white/10 rounded-2xl p-4 sm:p-6">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#00F0FF] flex items-center gap-1.5">
                    <Zap size={14} /> {isAr ? 'اختر الفئة أو الباقة' : 'Select Package / Denomination'}
                  </span>
                  <span className="text-[11px] font-mono text-gray-400">Digital Key / PIN</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {normalized.topUpPackages.map((pkg) => {
                    const isSelected = selectedPackageId === pkg.id;
                    const pkgPrice = pkg.price || product.price || 0;
                    const finalPkgPrice = applyVariantDiscount(pkgPrice);
                    const inStock = pkg.inStock;

                    return (
                      <button
                        key={pkg.id}
                        type="button"
                        onClick={() => setSelectedPackageId(pkg.id)}
                        className={`p-3.5 rounded-xl border text-start transition-all flex flex-col justify-between ${
                          isSelected
                            ? 'bg-[#00F0FF]/12 border-[#00F0FF] ring-1 ring-[#00F0FF]'
                            : 'bg-white/5 border-white/10 hover:bg-white/10'
                        }`}
                      >
                        <div>
                          <div className="flex justify-between items-start gap-2 mb-1">
                            <span className="text-xs font-black uppercase text-white">{pkg.name}</span>
                            <div
                              className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                isSelected ? 'border-[#00F0FF]' : 'border-white/25'
                              }`}
                            >
                              {isSelected && <div className="w-2 h-2 bg-[#00F0FF] rounded-full" />}
                            </div>
                          </div>
                          {pkg.bonus && (
                            <span className="inline-block text-[11px] font-bold text-emerald-400 mb-1">
                              +{pkg.bonus}
                            </span>
                          )}
                          <div className="text-sm font-black font-mono text-[#00F0FF] mt-1 tabular-nums">
                            {formatPrice(finalPkgPrice)}
                          </div>
                        </div>

                        <div className="text-[11px] font-bold mt-2 pt-2 border-t border-white/5">
                          <span className={inStock ? 'text-emerald-400' : 'text-red-400'}>
                            {inStock
                              ? t('product.in_stock', isAr ? 'متوفر' : 'In Stock')
                              : t('product.out_of_stock', isAr ? 'نفذت الكمية' : 'Out of Stock')}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3. SUBSCRIPTIONS PLANS */}
            {normalized.categoryType === 'Subscription' && (
              <div className="space-y-4 bg-[#121316] border border-white/10 rounded-2xl p-4 sm:p-6">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#00F0FF] flex items-center gap-1.5">
                    <Layers size={14} /> {isAr ? 'اختر مدة الاشتراك' : 'Select Subscription Plan'}
                  </span>
                  <span className="text-[11px] font-mono text-gray-400">Instant Activation</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {normalized.subscriptionPlans.map((plan) => {
                    const isSelected = selectedSubPlanId === plan.id;
                    const planPrice = plan.price || product.price || 0;
                    const finalPlanPrice = applyVariantDiscount(planPrice);
                    const inStock = plan.inStock;

                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSelectedSubPlanId(plan.id)}
                        className={`p-3.5 rounded-xl border text-start transition-all flex flex-col justify-between ${
                          isSelected
                            ? 'bg-[#00F0FF]/12 border-[#00F0FF] ring-1 ring-[#00F0FF]'
                            : 'bg-white/5 border-white/10 hover:bg-white/10'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-black uppercase text-white mb-1">{plan.duration}</div>
                          <div className="text-[11px] text-gray-400 truncate">{plan.name}</div>
                          <div className="text-sm font-black font-mono text-[#00F0FF] mt-2 tabular-nums">
                            {formatPrice(finalPlanPrice)}
                          </div>
                        </div>

                        <div className="text-[11px] font-bold mt-2 pt-2 border-t border-white/5">
                          <span className={inStock ? 'text-emerald-400' : 'text-red-400'}>
                            {inStock
                              ? t('product.in_stock', isAr ? 'متوفر' : 'In Stock')
                              : t('product.out_of_stock', isAr ? 'نفذت الكمية' : 'Out of Stock')}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 4. HARDWARE SPECS */}
            {normalized.categoryType === 'Hardware' && (
              <div className="space-y-3 bg-[#121316] border border-white/10 rounded-2xl p-4 sm:p-6">
                <span className="text-xs font-bold uppercase tracking-wider text-[#00F0FF] block">
                  {isAr ? 'حالة الجهاز والضمان' : 'Hardware Specifications & Warranty'}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 bg-white/5 rounded-xl border border-white/10">
                    <span className="text-[11px] font-semibold text-gray-400 block">
                      {isAr ? 'الحالة' : 'Condition'}
                    </span>
                    <span className="text-sm font-bold text-white">
                      {normalized.hardwareConfig.condition || 'Brand New Official'}
                    </span>
                  </div>
                  <div className="p-3 bg-white/5 rounded-xl border border-white/10">
                    <span className="text-[11px] font-semibold text-gray-400 block">
                      {isAr ? 'الضمان' : 'Official Warranty'}
                    </span>
                    <span className="text-sm font-bold text-emerald-400">
                      {normalized.hardwareConfig.warranty || '1 Year Official'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Purchase Action Row */}
            <div className="space-y-3.5 pt-1">
              <div className="flex flex-col sm:flex-row gap-3">
                {/* Quantity Stepper */}
                <div className="flex items-center bg-[#121316] border border-white/10 rounded-xl h-13 px-2 w-full sm:w-36 shrink-0">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(activeVariant.inStock ? 1 : 0, q - 1))}
                    disabled={!activeVariant.inStock || quantity <= 1}
                    aria-label={isAr ? 'تقليل الكمية' : 'Decrease quantity'}
                    className="flex-1 h-full flex items-center justify-center hover:bg-white/5 rounded-lg transition-colors text-gray-400 hover:text-white disabled:opacity-30"
                  >
                    <Minus size={16} />
                  </button>
                  <span className="w-10 text-center text-base font-black font-mono tabular-nums">
                    {activeVariant.inStock ? quantity : 0}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => (activeVariant.inStock ? Math.min(MAX_ORDER_QTY, q + 1) : 0))}
                    disabled={!activeVariant.inStock || quantity >= MAX_ORDER_QTY}
                    aria-label={isAr ? 'زيادة الكمية' : 'Increase quantity'}
                    className="flex-1 h-full flex items-center justify-center hover:bg-white/5 rounded-lg transition-colors text-gray-400 hover:text-white disabled:opacity-30"
                  >
                    <Plus size={16} />
                  </button>
                </div>

                {/* Add to Cart Button */}
                <button
                  type="button"
                  onClick={handleAddToCart}
                  disabled={isInCart || !activeVariant.inStock}
                  className={`w-full flex-1 min-h-[52px] px-6 py-3.5 rounded-xl font-black uppercase tracking-wider text-xs sm:text-sm flex items-center justify-center gap-2.5 transition-all ${
                    !activeVariant.inStock
                      ? 'bg-red-500/10 text-red-400 border border-red-500/20 cursor-not-allowed'
                      : isInCart || isAdded
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                      : 'bg-[#00F0FF] text-[#0B0B0F] shadow-[0_0_24px_rgba(0,240,255,0.25)] hover:bg-[#33F3FF] active:scale-[0.99] cursor-pointer'
                  }`}
                >
                  {!activeVariant.inStock ? (
                    <>
                      <AlertTriangle size={18} />
                      <span>{t('product.out_of_stock', 'Out of Stock')}</span>
                    </>
                  ) : isAdded || isInCart ? (
                    <>
                      <Check size={18} />
                      <span>{t('product.added', 'Added to Cart')}</span>
                    </>
                  ) : (
                    <>
                      <ShoppingCart size={18} />
                      <span>
                        {t('product.add_to_cart', 'Add to Cart')} &bull; {formatPrice(finalPrice)}
                      </span>
                    </>
                  )}
                </button>
              </div>

              {/* Wishlist + Direct WhatsApp Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => toggleWishlist(product.id)}
                  className={`min-h-[46px] px-5 py-3 border rounded-xl font-bold uppercase tracking-wider text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    isWishlisted
                      ? 'bg-rose-500/20 text-rose-400 border-rose-500/40'
                      : 'bg-white/5 text-white border-white/10 hover:bg-white/10'
                  }`}
                >
                  <Heart size={15} fill={isWishlisted ? 'currentColor' : 'none'} />
                  <span>
                    {isWishlisted
                      ? isAr
                        ? 'محفوظ في المفضلة'
                        : 'Saved in Wishlist'
                      : isAr
                      ? 'أضف للمفضلة'
                      : 'Add to Wishlist'}
                  </span>
                </button>

                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[46px] px-5 py-3 bg-[#25D366]/10 text-[#25D366] border border-[#25D366]/30 rounded-xl font-bold uppercase tracking-wider text-xs flex items-center justify-center gap-2 hover:bg-[#25D366] hover:text-black transition-all"
                >
                  <MessageSquare size={15} />
                  <span>{isAr ? 'استفسار عبر واتساب' : 'Order via WhatsApp'}</span>
                </a>
              </div>
            </div>

            {/* Trust Guarantees */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-white/10 text-xs text-gray-300 font-semibold">
              <div className="flex items-center gap-2">
                <Zap className="text-[#00F0FF] shrink-0" size={16} />
                <span>{isAr ? 'تسليم فوري بعد التحقق' : 'Instant Dispatch'}</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="text-[#00F0FF] shrink-0" size={16} />
                <span>{isAr ? 'ضمان رسمي لمدة عام' : '1-Year Full Warranty'}</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="text-[#00F0FF] shrink-0" size={16} />
                <span>{isAr ? 'دعم فني 24/7' : '24/7 Gamer Support'}</span>
              </div>
            </div>
          </motion.div>
        </div>

        {/* 3. FULL-WIDTH PRODUCT DETAILS & SYNOPSIS */}
        <section className="bg-[#121316] border border-white/10 rounded-2xl sm:rounded-3xl p-5 sm:p-8 lg:p-10 space-y-4">
          <div className="flex items-center gap-2.5 text-sm font-extrabold uppercase tracking-wider text-[#00F0FF]">
            <Info size={18} />
            <h2>{isAr ? 'نظرة عامة وتفاصيل المنتج' : 'About This Title'}</h2>
          </div>
          <p className="text-gray-300 text-sm sm:text-base leading-relaxed max-w-4xl whitespace-pre-wrap">
            {product.description ||
              product.shortDescription ||
              (isAr
                ? 'استمتع بأفضل تجربة لعب مع تسليم رقمي فوري وضمان شامل لمدة عام ودعم فني متواصل من ZeroLag.'
                : 'Experience this release with verified digital delivery, official 1-year warranty coverage, and dedicated gamer support from ZeroLag.')}
          </p>
        </section>

        {/* 4. FULL-WIDTH CUSTOMER REVIEWS */}
        <section className="pt-2">
          <ReviewSection productId={id!} />
        </section>

        {/* 5. RELATED PRODUCTS HORIZONTAL CAROUSEL */}
        {relatedProducts.length > 0 && (
          <div className="pt-6 border-t border-white/10">
            <ProductCarousel
              title={isAr ? 'منتجات مشابهة' : 'Related Releases'}
              subtitle={
                isAr
                  ? 'اختيارات إضافية قد تعجبك جاهزة للتسليم الفوري'
                  : 'Similar games and digital items ready for instant delivery'
              }
              products={relatedProducts}
              viewAllLink="/shop"
              viewAllLabel={isAr ? 'تصفح المتجر' : 'View Catalog'}
            />
          </div>
        )}
      </div>

      {/* COMPACT MOBILE STICKY ADD-TO-CART BAR */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-40 bg-[#121316]/95 backdrop-blur-xl border-t border-white/10 px-3.5 py-2.5 shadow-[0_-10px_30px_rgba(0,0,0,0.65)]">
        <div className="flex items-center justify-between gap-3 max-w-xl mx-auto">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-gray-400 truncate">{activeVariant.label}</div>
            <div className="text-base font-black text-[#00F0FF] font-mono tabular-nums">
              {formatPrice(finalPrice)}
            </div>
          </div>
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={isInCart || !activeVariant.inStock}
            className={`min-h-[44px] px-5 rounded-xl font-black uppercase tracking-wider text-xs flex items-center justify-center gap-2 shrink-0 transition-all ${
              !activeVariant.inStock
                ? 'bg-red-500/15 text-red-400 border border-red-500/30 cursor-not-allowed'
                : isInCart || isAdded
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                : 'bg-[#00F0FF] text-[#0B0B0F] hover:bg-[#33F3FF]'
            }`}
          >
            {!activeVariant.inStock ? (
              <span>{t('product.out_of_stock', 'Out of Stock')}</span>
            ) : isAdded || isInCart ? (
              <>
                <Check size={15} />
                <span>{t('product.added', 'Added')}</span>
              </>
            ) : (
              <>
                <ShoppingCart size={15} />
                <span>{t('product.add_to_cart', 'Add to Cart')}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* LIGHTBOX IMAGE ZOOM MODAL */}
      <AnimatePresence>
        {isLightboxOpen && activeSrc && (
          <div className="fixed inset-0 z-[300] flex items-center justify-center p-3 sm:p-6 bg-black/92 backdrop-blur-md">
            <button
              type="button"
              onClick={() => setIsLightboxOpen(false)}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="fixed top-4 end-4 z-20 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
            >
              <X size={20} />
            </button>

            {galleryList.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setLightboxError(false);
                    setActiveMediaUrl(galleryList[(activeMediaIndex - 1 + galleryList.length) % galleryList.length]);
                  }}
                  aria-label="Previous image"
                  className="fixed start-3 sm:start-6 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                >
                  <ChevronLeft size={20} className={isRTL ? 'rotate-180' : ''} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLightboxError(false);
                    setActiveMediaUrl(galleryList[(activeMediaIndex + 1) % galleryList.length]);
                  }}
                  aria-label="Next image"
                  className="fixed end-3 sm:end-6 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                >
                  <ChevronRight size={20} className={isRTL ? 'rotate-180' : ''} />
                </button>
              </>
            )}

            {lightboxError ? (
              <div
                onClick={() => setIsLightboxOpen(false)}
                className="flex flex-col items-center justify-center gap-3 p-10 rounded-2xl bg-[#121316] border border-white/10 text-center max-w-sm"
              >
                <Gamepad2 size={36} className="text-[#00F0FF]" />
                <p className="text-sm font-bold text-white">{displayName}</p>
                <p className="text-xs text-gray-400">{isAr ? 'الصورة غير متوفرة حالياً' : 'Preview image unavailable'}</p>
              </div>
            ) : (
              <motion.img
                key={activeSrc}
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.94, opacity: 0 }}
                src={activeSrc}
                alt={displayName}
                referrerPolicy="no-referrer"
                onLoad={(e) => {
                  if (e.currentTarget.naturalWidth <= 2 || e.currentTarget.naturalHeight <= 2) {
                    setLightboxError(true);
                  }
                }}
                onError={() => setLightboxError(true)}
                className="max-w-full max-h-[88dvh] object-contain rounded-xl shadow-2xl"
                onClick={() => setIsLightboxOpen(false)}
              />
            )}
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
