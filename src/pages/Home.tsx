import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Play,
  Star,
  ShieldCheck,
  Zap,
  X,
  Award,
  HelpCircle,
  CheckCircle2,
  ChevronDown,
  Gamepad2,
  Flame,
  CreditCard,
  Monitor,
  Layers,
  Cpu,
  Sparkles,
  AlertTriangle,
  RefreshCcw,
} from 'lucide-react';
import ProductCarousel from '../components/ProductCarousel';
import ProductImage from '../components/ProductImage';
import FlashSale from '../components/FlashSale';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { apiService, CatalogLoadError } from '../lib/apiService';
import { computeProductPriceSummary } from '../lib/productNormalizer';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../App';

export default function Home() {
  const { language, isRTL } = useLanguage();
  const isAr = language === 'ar';
  const { storeSettings } = useAuth();

  const [products, setProducts] = useState<any[]>([]);
  const [homepageSections, setHomepageSections] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<CatalogLoadError | null>(null);
  const [isTrailerOpen, setIsTrailerOpen] = useState(false);
  const [expandedFaq, setExpandedFaq] = useState<number | null>(0);
  const [currentBannerIndex, setCurrentBannerIndex] = useState(0);
  const [dbBanners, setDbBanners] = useState<any[]>([]);

  // Parse YouTube trailer link
  const getYoutubeEmbedUrl = (url: string = '') => {
    if (!url) return '';
    let videoId = '';
    try {
      if (url.includes('youtube.com/embed/')) {
        const parts = url.split('youtube.com/embed/');
        if (parts[1]) videoId = parts[1].split(/[?#]/)[0];
      } else if (url.includes('youtube.com/watch')) {
        const parts = url.split('?');
        if (parts[1]) {
          const searchParams = new URLSearchParams(parts[1]);
          videoId = searchParams.get('v') || '';
        }
      } else if (url.includes('youtu.be/')) {
        const parts = url.split('youtu.be/');
        if (parts[1]) videoId = parts[1].split(/[?#]/)[0];
      }
    } catch (e) {
      console.error('Failed to parse YouTube URL', e);
    }
    return videoId ? `https://www.youtube.com/embed/${videoId}?autoplay=1` : url;
  };

  const trailerEmbedUrl = storeSettings?.trailerUrl ? getYoutubeEmbedUrl(storeSettings.trailerUrl) : '';
  const showTrailerButton = !!storeSettings?.trailerUrl;

  // Realtime subscription to banners
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'featured_banners'),
      (snap) => {
        const parsed = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
        const now = new Date();
        const active = parsed.filter((b: any) => {
          if (b.isActive === false) return false;
          if (b.isArchived === true) return false;
          if (b.startDate && now < new Date(b.startDate)) return false;
          if (b.endDate && now > new Date(b.endDate)) return false;
          return true;
        });
        active.sort((a: any, b: any) => (a.displayOrder || 0) - (b.displayOrder || 0));
        setDbBanners(active);
      },
      (err) => {
        console.error('Failed loading featured banners:', err);
      }
    );
    return () => unsub();
  }, []);

  // Realtime subscription to homepage sections
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'homepage_sections'),
      (snap) => {
        const parsed = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
        const active = parsed.filter((s: any) => s.isActive !== false);
        active.sort((a: any, b: any) => (a.sortOrder || 0) - (b.sortOrder || 0));
        setHomepageSections(active);
      },
      (err) => {
        console.error('Failed loading homepage sections:', err);
      }
    );
    return () => unsub();
  }, []);

  const fetchHomeCatalog = async (bypassDedup = false) => {
    setLoading(true);
    setCatalogError(null);
    try {
      const list = await apiService.getCatalogProducts({ bypassDedup });
      setProducts(list);
    } catch (err: any) {
      console.error('Failed loading products on Home:', err);
      const classified =
        err instanceof CatalogLoadError
          ? err
          : new CatalogLoadError({
              category: 'UNEXPECTED_ERROR',
              code: 'home_fetch_failed',
              message: err?.message || String(err),
              userMessage: isAr
                ? 'تعذر تحميل قائمة الألعاب حالياً. يرجى المحاولة مرة أخرى.'
                : 'Unable to load store products right now. Please try again.',
            });
      setCatalogError(classified);
    } finally {
      setLoading(false);
    }
  };

  // Load sanitized storefront products (never exposes numeric stock counts)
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
        console.error('Failed loading products:', err);
        if (isMounted) {
          setCatalogError(
            err instanceof CatalogLoadError
              ? err
              : new CatalogLoadError({
                  category: 'UNEXPECTED_ERROR',
                  code: 'home_fetch_failed',
                  message: err?.message || String(err),
                  userMessage: isAr
                    ? 'تعذر تحميل قائمة الألعاب حالياً. يرجى المحاولة مرة أخرى.'
                    : 'Unable to load store products right now. Please try again.',
                })
          );
          setLoading(false);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [isAr]);

  // Cycle banners
  useEffect(() => {
    if (dbBanners.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentBannerIndex((prev) => (prev + 1) % dbBanners.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [dbBanners.length]);

  const activeBanner = dbBanners[currentBannerIndex] || dbBanners[0];

  // Featured Releases: featured/trending first, fallback to active catalog
  const featuredProducts = useMemo(() => {
    const featured = products.filter((p) => p.isFeatured || p.featured);
    if (featured.length >= 6) return featured.slice(0, 14);
    const seen = new Set(featured.map((p) => p.id));
    return [...featured, ...products.filter((p) => !seen.has(p.id))].slice(0, 14);
  }, [products]);

  // Top Flash Deal dynamically resolved from highest active discount across available variants
  const flashDeal = useMemo(() => {
    const discounted = products
      .filter((p) => {
        if (Number(p.discount) <= 0 || p.stockStatus === 'Out of Stock') return false;
        const summary = computeProductPriceSummary(p);
        return summary.isAvailable && summary.originalMinPrice > 0;
      })
      .sort((a, b) => Number(b.discount) - Number(a.discount));
    if (discounted.length === 0) return null;
    const top = discounted[0];
    const topSummary = computeProductPriceSummary(top);
    // Anchor end of daily flash window cleanly without resetting per render
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    return {
      productId: top.id,
      name: top.name,
      nameAr: top.nameAr,
      price: topSummary.originalMinPrice,
      priceSummary: topSummary,
      discount: Number(top.discount),
      imageUrl: top.imageUrl,
      category: top.category,
      endTime: end,
    };
  }, [products]);

  // Category-specific shelves for rich multi-row browsing (only rendered if populated)
  const playstationShelf = useMemo(
    () =>
      products
        .filter((p) => {
          const plat = (p.platform || '').toUpperCase();
          const cat = (p.category || '').toLowerCase();
          return (
            (plat.includes('PS') || plat.includes('PLAYSTATION')) &&
            !cat.includes('hardware') &&
            !cat.includes('gift') &&
            !cat.includes('top')
          );
        })
        .slice(0, 12),
    [products]
  );

  const cardsAndSubsShelf = useMemo(
    () =>
      products
        .filter((p) => {
          const cat = (p.category || '').toLowerCase();
          return cat.includes('gift') || cat.includes('top') || cat.includes('sub');
        })
        .slice(0, 12),
    [products]
  );

  const hardwareShelf = useMemo(
    () =>
      products
        .filter((p) => (p.category || '').toLowerCase().includes('hardware'))
        .slice(0, 12),
    [products]
  );

  // Quick platform/category gateway tiles
  const categoryTiles = [
    {
      label: isAr ? 'جميع الألعاب' : 'All Games',
      to: '/shop',
      icon: <Gamepad2 size={18} className="text-[#00F0FF]" />,
    },
    {
      label: isAr ? 'بلايستيشن' : 'PlayStation',
      to: '/shop?platform=PS5',
      icon: <Layers size={18} className="text-blue-400" />,
    },
    {
      label: isAr ? 'ألعاب PC' : 'PC Gaming',
      to: '/shop?platform=PC',
      icon: <Monitor size={18} className="text-purple-400" />,
    },
    {
      label: isAr ? 'اشتراكات بلس' : 'Subscriptions',
      to: '/shop?category=Subscriptions',
      icon: <Sparkles size={18} className="text-amber-400" />,
    },
    {
      label: isAr ? 'بطاقات الهدايا' : 'Gift Cards',
      to: '/shop?category=Gift%20Cards',
      icon: <CreditCard size={18} className="text-emerald-400" />,
    },
    {
      label: isAr ? 'شحن الألعاب' : 'Top Up',
      to: '/shop?category=Top%20Up',
      icon: <Zap size={18} className="text-[#00F0FF]" />,
    },
    {
      label: isAr ? 'هاردوير وإكسسوارات' : 'Hardware & Gear',
      to: '/shop?category=Hardware',
      icon: <Cpu size={18} className="text-rose-400" />,
    },
  ];

  // FAQ List
  const faqList = [
    {
      q: isAr
        ? 'ما هو الفرق بين الحساب الرئيسي (Primary) والحساب الثانوي (Secondary)؟'
        : 'What is the difference between Primary and Secondary account slots?',
      a: isAr
        ? 'الحساب الرئيسي (Primary) يتيح لك تشغيل اللعبة من حسابك الشخصي واللعب بدون الحاجة للاتصال بالإنترنت بعد التحميل. أما الحساب الثانوي (Secondary) فيتطلب تشغيل اللعبة من الحساب المستلم مباشرة مع ضرورة اتصال جهازك بالإنترنت.'
        : 'A Primary account slot lets you activate the account as primary on your console and play through your personal profile (even offline). A Secondary account requires launching the game from the provided account while connected to the internet.',
    },
    {
      q: isAr
        ? 'كيف يعمل نظام الضمان الشامل لمدة عام؟'
        : 'How does the 1-Year Comprehensive Warranty work?',
      a: isAr
        ? 'كل طلب رقمي مشمول بضمان رسمي كامل لمدة عام كامل. في حال حدوث أي تحديث أمني أو تغيير لكلمة المرور، يمكنك استلام التحديثات فوراً من لوحة حسابك أو عبر فريق الدعم على الواتساب.'
        : 'Every digital account purchase is backed by our 1-Year SLA warranty. If credentials or security prompts ever require an update, our automated recovery & WhatsApp support resolves it promptly.',
    },
    {
      q: isAr
        ? 'ما هي طرق الدفع المتاحة داخل مصر؟'
        : 'What payment methods are supported in Egypt?',
      a: isAr
        ? 'نوفر الدفع الفوري عبر إنستاباي (InstaPay)، محفظة فودافون كاش، البطاقات البنكية (فيزا وماستركارد)، والدفع عند الاستلام للأجهزة ومستلزمات الهاردوير.'
        : 'We accept instant transfers via InstaPay, Vodafone Cash, debit/credit cards (Visa & MasterCard), and Cash on Delivery for physical hardware items.',
    },
  ];

  const handlePrevBanner = () => {
    setCurrentBannerIndex((prev) => (prev - 1 + dbBanners.length) % dbBanners.length);
  };
  const handleNextBanner = () => {
    setCurrentBannerIndex((prev) => (prev + 1) % dbBanners.length);
  };

  return (
    <div className="space-y-12 sm:space-y-16 lg:space-y-20 overflow-x-clip">
      {/* 1. HERO SHOWCASE CAROUSEL */}
      <section className="pt-3 sm:pt-5">
        <div className="zl-container">
          {activeBanner ? (
            <div className="relative rounded-2xl sm:rounded-3xl overflow-hidden border border-white/10 bg-[#121316] min-h-[340px] sm:min-h-[410px] lg:min-h-[460px] flex items-end lg:items-center shadow-2xl group">
              {/* Full-bleed Campaign Image */}
              <div className="absolute inset-0">
                <ProductImage
                  src={activeBanner.imageUrl}
                  alt={activeBanner.title}
                  role="banner"
                  fit="cover"
                  priority
                  aspectRatio="w-full h-full"
                  bgClassName="bg-[#0B0B0F]"
                />
                {/* Scrim overlays ensuring legible copy on every screen */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 z-10 bg-gradient-to-t from-[#0B0B0F] via-[#0B0B0F]/75 to-[#0B0B0F]/25 lg:hidden"
                />
                <div
                  aria-hidden="true"
                  className={`hidden lg:block absolute inset-0 z-10 ${
                    isRTL
                      ? 'bg-gradient-to-l from-[#0B0B0F] via-[#0B0B0F]/80 to-transparent'
                      : 'bg-gradient-to-r from-[#0B0B0F] via-[#0B0B0F]/80 to-transparent'
                  }`}
                />
              </div>

              {/* Hero Content Overlay */}
              <div className="relative z-20 w-full p-5 sm:p-8 lg:p-12 xl:p-14 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                <div className="max-w-2xl space-y-4 text-start">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#00F0FF]/15 border border-[#00F0FF]/35 text-[#00F0FF] text-xs font-bold backdrop-blur-md">
                    <Flame size={13} />
                    <span>{isAr ? 'عرض مميز' : 'Featured Release'}</span>
                  </div>

                  <h1 className="text-2xl sm:text-4xl lg:text-5xl xl:text-6xl font-black uppercase tracking-tight text-white leading-[1.06]">
                    {activeBanner.title}
                  </h1>

                  {activeBanner.subtitle && (
                    <p className="text-gray-200 text-xs sm:text-sm lg:text-base max-w-xl leading-relaxed">
                      {activeBanner.subtitle}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Link
                      to={activeBanner.buttonUrl || '/shop'}
                      className="px-6 py-3 sm:py-3.5 bg-[#00F0FF] hover:bg-[#33F3FF] text-[#0B0B0F] font-black uppercase tracking-wider text-xs rounded-xl shadow-[0_0_24px_rgba(0,240,255,0.3)] transition-all inline-flex items-center gap-2"
                    >
                      <span>{activeBanner.buttonText || (isAr ? 'استكشف العرض' : 'Shop Now')}</span>
                      <ChevronRight size={15} className={isRTL ? 'rotate-180' : ''} />
                    </Link>

                    <Link
                      to="/shop"
                      className="px-5 py-3 sm:py-3.5 bg-white/10 hover:bg-white/15 backdrop-blur-md border border-white/15 text-white font-bold uppercase tracking-wider text-xs rounded-xl transition-all"
                    >
                      {isAr ? 'تصفح المتجر' : 'Browse All'}
                    </Link>

                    {showTrailerButton && (
                      <button
                        type="button"
                        onClick={() => setIsTrailerOpen(true)}
                        className="px-5 py-3 sm:py-3.5 bg-[#0B0B0F]/70 hover:bg-black border border-white/15 text-white font-bold uppercase tracking-wider text-xs rounded-xl transition-all inline-flex items-center gap-2"
                      >
                        <Play size={14} fill="currentColor" />
                        <span>{isAr ? 'الفيديو' : 'Watch Trailer'}</span>
                      </button>
                    )}
                  </div>

                  {/* Quick Trust Bar */}
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-gray-300 font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <Zap size={14} className="text-[#00F0FF]" />
                      {isAr ? 'تسليم فوري' : 'Instant Dispatch'}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck size={14} className="text-emerald-400" />
                      {isAr ? 'ضمان عام كامل' : '1-Year Warranty'}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Star size={14} className="text-amber-400" />
                      {isAr ? 'تقييم 4.9/5' : '4.9/5 Rated'}
                    </span>
                  </div>
                </div>

                {/* Banner Navigation Controls & Dots */}
                {dbBanners.length > 1 && (
                  <div className="flex items-center gap-3 self-end">
                    <div className="flex items-center gap-1.5 bg-[#0B0B0F]/70 backdrop-blur-md border border-white/10 px-2.5 py-2 rounded-full">
                      {dbBanners.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setCurrentBannerIndex(idx)}
                          aria-label={`Banner ${idx + 1}`}
                          className={`h-2 rounded-full transition-all ${
                            currentBannerIndex === idx ? 'w-6 bg-[#00F0FF]' : 'w-2 bg-white/30 hover:bg-white/50'
                          }`}
                        />
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handlePrevBanner}
                        aria-label={isAr ? 'البانر السابق' : 'Previous banner'}
                        className="w-10 h-10 rounded-xl bg-[#0B0B0F]/80 backdrop-blur-md border border-white/15 hover:border-[#00F0FF]/50 text-white hover:text-[#00F0FF] flex items-center justify-center transition-colors"
                      >
                        {isRTL ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
                      </button>
                      <button
                        type="button"
                        onClick={handleNextBanner}
                        aria-label={isAr ? 'البانر التالي' : 'Next banner'}
                        className="w-10 h-10 rounded-xl bg-[#0B0B0F]/80 backdrop-blur-md border border-white/15 hover:border-[#00F0FF]/50 text-white hover:text-[#00F0FF] flex items-center justify-center transition-colors"
                      >
                        {isRTL ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Fallback Commercial Storefront Hero when no campaign banners are active */
            <div className="relative rounded-2xl sm:rounded-3xl overflow-hidden border border-white/10 bg-gradient-to-br from-[#121319] via-[#10121B] to-[#0B0B0F] p-6 sm:p-10 lg:p-14">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -end-20 w-80 h-80 bg-[#00F0FF]/10 rounded-full blur-3xl"
              />
              <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-7 space-y-5 text-start">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#00F0FF]/10 border border-[#00F0FF]/30 text-[#00F0FF] text-xs font-bold">
                    <Gamepad2 size={14} />
                    <span>{isAr ? 'الوجهة الأولى لألعاب الفيديو في مصر' : 'Egypt’s Premier Gaming Store'}</span>
                  </div>

                  <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black uppercase tracking-tight text-white leading-[1.06]">
                    {isAr ? (
                      <>
                        أفضل الألعاب الرقمية <br />
                        <span className="text-[#00F0FF]">بأسرع تسليم وأفضل سعر</span>
                      </>
                    ) : (
                      <>
                        ELITE GAMING <br />
                        <span className="text-[#00F0FF]">GAMES & GEAR</span>
                      </>
                    )}
                  </h1>

                  <p className="text-gray-300 text-sm sm:text-base max-w-xl leading-relaxed">
                    {isAr
                      ? 'تسليم فوري لحسابات بلايستيشن واشتراكات بلس وبطاقات الهدايا وأحدث ألعاب الكمبيوتر مع ضمان رسمي لمدة عام.'
                      : 'Instant digital delivery for PlayStation accounts, PS Plus subscriptions, gift cards, and PC titles backed by our 1-year warranty.'}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Link
                      to="/shop"
                      className="px-7 py-3.5 bg-[#00F0FF] hover:bg-[#33F3FF] text-[#0B0B0F] font-black uppercase tracking-wider text-xs rounded-xl shadow-[0_0_20px_rgba(0,240,255,0.28)] transition-all inline-flex items-center gap-2"
                    >
                      <span>{isAr ? 'تصفح المتجر' : 'Explore Shop'}</span>
                      <ChevronRight size={15} className={isRTL ? 'rotate-180' : ''} />
                    </Link>

                    {showTrailerButton && (
                      <button
                        type="button"
                        onClick={() => setIsTrailerOpen(true)}
                        className="px-6 py-3.5 bg-white/5 hover:bg-white/10 border border-white/10 text-white font-bold uppercase tracking-wider text-xs rounded-xl transition-all inline-flex items-center gap-2"
                      >
                        <Play size={15} fill="currentColor" />
                        <span>{isAr ? 'مشاهدة الفيديو' : 'Watch Trailer'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Top catalog cover showcase when no banner uploaded */}
                <div className="lg:col-span-5 grid grid-cols-3 gap-3">
                  {featuredProducts.slice(0, 3).map((item) => (
                    <Link
                      key={item.id}
                      to={`/product/${item.id}`}
                      className="group block rounded-xl overflow-hidden border border-white/10 hover:border-[#00F0FF]/50 transition-all shadow-lg aspect-[2/3] bg-[#0B0C10]"
                    >
                      <ProductImage
                        src={item.imageUrl}
                        alt={isAr && item.nameAr ? item.nameAr : item.name}
                        role="cover"
                        fit="cover"
                        aspectRatio="w-full h-full"
                        hoverZoom
                      />
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. QUICK CATEGORY & PLATFORM GATEWAY */}
      <section className="zl-container">
        <div className="flex sm:grid sm:grid-cols-4 lg:grid-cols-7 gap-2.5 sm:gap-3 overflow-x-auto scrollbar-hide pb-1">
          {categoryTiles.map((tile) => (
            <Link
              key={tile.to}
              to={tile.to}
              className="shrink-0 sm:shrink min-w-[132px] sm:min-w-0 p-3 sm:p-3.5 rounded-xl bg-[#121316] hover:bg-[#17191F] border border-white/10 hover:border-[#00F0FF]/40 transition-all flex items-center gap-2.5 group"
            >
              <div className="w-9 h-9 rounded-lg bg-white/5 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                {tile.icon}
              </div>
              <span className="text-xs font-bold text-gray-200 group-hover:text-white truncate">
                {tile.label}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* 3. FEATURED RELEASES CAROUSEL / ERROR & EMPTY STATES */}
      <div className="zl-container">
        {catalogError && !loading ? (
          <div className="rounded-2xl border border-amber-500/25 bg-[#121316] p-6 sm:p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-400 mx-auto flex items-center justify-center">
              <AlertTriangle size={22} />
            </div>
            <div className="space-y-1.5 max-w-lg mx-auto">
              <h2 className="text-lg font-extrabold text-white">
                {isAr ? 'تعذر تحميل كتالوج المتجر' : 'Unable to Load Store Catalog'}
              </h2>
              <p className="text-xs sm:text-sm text-gray-400 leading-relaxed">
                {catalogError.userMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={() => fetchHomeCatalog(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#00F0FF] hover:bg-[#33F3FF] text-[#0B0B0F] font-bold text-xs rounded-xl transition-all cursor-pointer"
            >
              <RefreshCcw size={14} />
              <span>{isAr ? 'إعادة المحاولة' : 'Retry Loading Products'}</span>
            </button>
          </div>
        ) : (
          <ProductCarousel
            title={isAr ? 'الألعاب الأكثر طلباً' : 'Featured Releases'}
            subtitle={
              isAr
                ? 'مجموعة مختارة من أحدث الإصدارات والعروض الجاهزة للتسليم الفوري'
                : 'Top curated titles ready for instant digital access'
            }
            products={featuredProducts}
            loading={loading}
            emptyLabel={
              isAr
                ? 'لا توجد منتجات منشورة متاحة حالياً في المتجر.'
                : 'No published products are currently available in the store.'
            }
            viewAllLink="/shop"
            viewAllLabel={isAr ? 'تصفح الكتالوج' : 'View All'}
            sectionIcon={<Flame size={20} />}
          />
        )}
      </div>

      {/* 4. DYNAMIC FLASH DEAL SPOTLIGHT */}
      {flashDeal && (
        <section className="zl-container">
          <FlashSale {...flashDeal} />
        </section>
      )}

      {/* 5. ADMIN-CONFIGURED DYNAMIC HOMEPAGE CAROUSELS */}
      {homepageSections.map((section) => {
        const secProducts = products.filter((p) => section.assignedProductIds?.includes(p.id));
        if (secProducts.length === 0) return null;

        const secTitle =
          isAr && section.titleAr ? section.titleAr : section.titleEn || section.title || 'Collection';

        return (
          <div key={section.id} className="zl-container">
            <ProductCarousel
              title={secTitle}
              subtitle={
                isAr
                  ? 'مجموعة منسقة ومضمونة بالكامل مع دعم فني متواصل'
                  : 'Curated collection backed by our 1-year warranty coverage'
              }
              products={secProducts}
              viewAllLink={`/shop?homepage_section=${section.id}`}
              viewAllLabel={isAr ? 'عرض الكل' : 'View All'}
              headerBannerUrl={section.bannerUrl || undefined}
            />
          </div>
        );
      })}

      {/* 6. PLAYSTATION & SUBSCRIPTIONS / HARDWARE CATEGORY CAROUSELS */}
      {playstationShelf.length > 0 && homepageSections.length === 0 && (
        <div className="zl-container">
          <ProductCarousel
            title={isAr ? 'ألعاب بلايستيشن' : 'PlayStation Spotlight'}
            subtitle={
              isAr
                ? 'حسابات PS5 و PS4 أصلية بباقات الأساسي والثانوي'
                : 'Primary and Secondary PS5 & PS4 slots ready to download'
            }
            products={playstationShelf}
            viewAllLink="/shop?platform=PS5"
            sectionIcon={<Gamepad2 size={20} />}
          />
        </div>
      )}

      {cardsAndSubsShelf.length > 0 && (
        <div className="zl-container">
          <ProductCarousel
            title={isAr ? 'اشتراكات وبطاقات الشحن' : 'Gift Cards & Subscriptions'}
            subtitle={
              isAr
                ? 'بطاقات ستور واشتراكات بلايستيشن بلس وشحن الألعاب الفوري'
                : 'Digital gift cards, PS Plus tiers, and instant top-up packages'
            }
            products={cardsAndSubsShelf}
            viewAllLink="/shop?category=Gift%20Cards"
            sectionIcon={<CreditCard size={20} />}
            accentColor="#10B981"
          />
        </div>
      )}

      {hardwareShelf.length > 0 && (
        <div className="zl-container">
          <ProductCarousel
            title={isAr ? 'الأجهزة والإكسسوارات' : 'Gaming Hardware & Accessories'}
            subtitle={
              isAr
                ? 'أجهزة تحكم وإكسسوارات أصلية مع توصيل سريع داخل مصر'
                : 'Controllers, headsets, and consoles with reliable local delivery'
            }
            products={hardwareShelf}
            viewAllLink="/shop?category=Hardware"
            sectionIcon={<Cpu size={20} />}
            accentColor="#A855F7"
          />
        </div>
      )}

      {/* 7. VALUE PILLARS */}
      <section className="zl-container">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {[
            {
              icon: <Zap size={20} className="text-[#00F0FF]" />,
              title: isAr ? 'تسليم فوري ومباشر' : 'Instant Automated Delivery',
              desc: isAr
                ? 'استلم بيانات حسابك فور تأكيد الدفع عبر الموقع والبريد الإلكتروني.'
                : 'Receive your account credentials on screen and via email right after verification.',
            },
            {
              icon: <ShieldCheck size={20} className="text-[#00F0FF]" />,
              title: isAr ? 'ضمان حقيقي لمدة عام' : '1-Year Full Warranty',
              desc: isAr
                ? 'حسابات رسمية محمية ومضمونة ضد أي تغيير مع خدمة دعم مستمرة.'
                : 'Protected game accounts backed by our 1-year guarantee against credential resets.',
            },
            {
              icon: <Award size={20} className="text-[#00F0FF]" />,
              title: isAr ? 'طرق دفع محلية مرنة' : 'Flexible Local Payments',
              desc: isAr
                ? 'ادفع بسهولة عبر إنستاباي، فودافون كاش، أو البطاقات البنكية.'
                : 'Pay seamlessly via InstaPay, Vodafone Cash, or debit/credit cards.',
            },
            {
              icon: <CheckCircle2 size={20} className="text-[#00F0FF]" />,
              title: isAr ? 'دعم فني 24/7' : '24/7 Gamer Support',
              desc: isAr
                ? 'فريق متخصص لمساعدتك في تفعيل الألعاب وحل أي استفسار.'
                : 'Dedicated gaming specialists on WhatsApp & Tickets for activation support.',
            },
          ].map((pillar, i) => (
            <div key={i} className="p-5 rounded-2xl bg-[#121316] border border-white/10 space-y-3 text-start">
              <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center">
                {pillar.icon}
              </div>
              <h3 className="text-sm font-bold text-white">{pillar.title}</h3>
              <p className="text-xs text-gray-400 leading-relaxed">{pillar.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 8. FREQUENTLY ASKED QUESTIONS */}
      <section className="zl-container pb-6">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="text-center space-y-2">
            <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-white flex flex-wrap items-center justify-center gap-2">
              <HelpCircle size={24} className="text-[#00F0FF] shrink-0" />
              <span>{isAr ? 'الأسئلة الشائعة' : 'Frequently Asked Questions'}</span>
            </h2>
            <p className="text-xs sm:text-sm text-gray-400">
              {isAr
                ? 'كل ما تحتاج لمعرفته حول الحسابات الرقمية وطرق التفعيل'
                : 'Everything you need to know about digital slots, activation, and warranty'}
            </p>
          </div>

          <div className="space-y-3">
            {faqList.map((faq, idx) => {
              const isOpen = expandedFaq === idx;
              return (
                <div
                  key={idx}
                  className="bg-[#121316] border border-white/10 rounded-xl overflow-hidden transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedFaq(isOpen ? null : idx)}
                    className="w-full p-4 sm:p-5 text-start flex justify-between items-center gap-4 cursor-pointer whitespace-normal"
                  >
                    <span className="text-sm font-bold text-white leading-snug">{faq.q}</span>
                    <ChevronDown
                      size={16}
                      className={`text-gray-400 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180 text-[#00F0FF]' : ''
                      }`}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: 'auto' }}
                        exit={{ height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="p-4 sm:p-5 pt-0 border-t border-white/5 text-xs sm:text-sm text-gray-400 leading-relaxed">
                          {faq.a}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Trailer Modal */}
      <AnimatePresence>
        {isTrailerOpen && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
            <div className="relative w-full max-w-4xl aspect-video bg-black rounded-2xl overflow-hidden border border-white/10 shadow-2xl">
              <button
                type="button"
                onClick={() => setIsTrailerOpen(false)}
                aria-label={isAr ? 'إغلاق الفيديو' : 'Close trailer'}
                className="absolute top-3 end-3 z-10 w-10 h-10 flex items-center justify-center bg-black/70 rounded-full text-white hover:bg-white/20 transition-all"
              >
                <X size={20} />
              </button>
              <iframe
                className="w-full h-full"
                src={trailerEmbedUrl}
                title="ZeroLag Trailer"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
