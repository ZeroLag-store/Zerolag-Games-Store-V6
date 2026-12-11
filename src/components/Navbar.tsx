import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ShoppingCart, User, Menu, X, LogIn, Settings, Search, PhoneCall,
  Home, ShoppingBag, Cpu, Coins, Info, HelpCircle, Package, Heart, ChevronRight
} from 'lucide-react';
import { useState, useEffect } from 'react';
import { useAuth } from '../App';
import { motion, AnimatePresence } from 'motion/react';
import Logo from './Logo';
import SmartSearch from './SmartSearch';
import HeaderSearch from './HeaderSearch';
import PWAInstallButton from './PWAInstallButton';
import { useLanguage } from '../contexts/LanguageContext';
import { auth } from '../firebase';
import { signOut } from 'firebase/auth';

export default function Navbar() {
  const { user, isAdmin, storeSettings, cart, showToast, setIsCartOpen } = useAuth();
  const { language, setLanguage, t, isRTL } = useLanguage();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  // Sync body scroll lock & Escape handler when mobile drawer is open
  useEffect(() => {
    document.body.style.overflow = isMobileMenuOpen ? 'hidden' : '';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isMobileMenuOpen) {
        setIsMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isMobileMenuOpen]);

  // Close mobile drawer on route navigation
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname, location.search]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      showToast(language === 'ar' ? 'تم تسجيل الخروج بنجاح' : 'Logged out successfully');
      setIsMobileMenuOpen(false);
      navigate('/');
    } catch {
      showToast(language === 'ar' ? 'فشل تسجيل الخروج' : 'Logout failed');
    }
  };

  const desktopLinks = [
    { name: t('nav.home', 'Home'), path: '/' },
    { name: t('nav.shop', 'Shop'), path: '/shop' },
    { name: t('nav.hardware', 'Hardware'), path: '/shop?category=Hardware' },
    { name: t('nav.track', 'Track Accounts'), path: '/lookup' },
    { name: t('nav.about', 'About'), path: '/about' },
    { name: t('nav.contact', 'Contact'), path: '/contact' },
  ];

  const mobileLinks = [
    { name: t('nav.home', 'Home'), path: '/' },
    { name: t('nav.shop', 'Shop'), path: '/shop' },
    { name: t('nav.hardware', 'Hardware'), path: '/shop?category=Hardware' },
    { name: t('nav.top_up', 'Top Up'), path: '/shop?category=Top%20Up' },
    { name: t('nav.track_orders', 'Track Orders'), path: '/lookup' },
    { name: t('nav.about', 'About'), path: '/about' },
    { name: t('nav.contact', 'Contact'), path: '/contact' },
    { name: t('nav.support', 'Support'), path: '#', isSupport: true },
  ];

  const handleMobileLinkClick = (link: any) => {
    setIsMobileMenuOpen(false);
    if (link.isSupport) {
      if ((window as any).openSupportHub) {
        (window as any).openSupportHub();
      } else {
        window.dispatchEvent(new CustomEvent('toggle-support-hub'));
      }
    }
  };

  const isLinkActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    if (path.includes('?')) {
      const [p, q] = path.split('?');
      return location.pathname === p && location.search.includes(q);
    }
    return location.pathname === path && !location.search.includes('category=Hardware');
  };

  const cartCount = cart.reduce((total, item) => total + (item.quantity || 1), 0);

  return (
    <nav className="fixed top-0 inset-x-0 z-50 bg-[#0B0B0F]/95 backdrop-blur-md border-b border-white/10 py-2.5 sm:py-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
      <div className="zl-container flex items-center justify-between gap-2 sm:gap-3 lg:gap-5 min-w-0">
        {/* Left: Brand Logo */}
        <Link to="/" className="group min-w-0 flex-1 lg:flex-initial flex items-center overflow-hidden">
          <Logo storeSettings={storeSettings} compactMobile />
        </Link>

        {/* Center: Primary Navigation Links on Desktop */}
        <div className="hidden lg:flex items-center gap-4 xl:gap-6 min-w-0">
          {desktopLinks.map((link) => {
            const active = isLinkActive(link.path);
            return (
              <Link
                key={link.path}
                to={link.path}
                className={`text-xs xl:text-[13px] font-bold transition-colors uppercase tracking-wider relative py-1 whitespace-nowrap shrink-0 ${
                  active ? 'text-[#00F0FF]' : 'text-gray-200 hover:text-[#00F0FF]'
                }`}
              >
                {link.name}
                <span
                  className={`absolute -bottom-0.5 inset-x-0 h-[2px] bg-[#00F0FF] transition-transform origin-center ${
                    active ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
                  }`}
                />
              </Link>
            );
          })}
        </div>

        {/* Right: Search Bar (xl+), Action Controls & Account */}
        <div className="flex items-center gap-1 min-[375px]:gap-1.5 sm:gap-2.5 shrink-0">
          {/* Desktop Inline Search Bar (1280px+) */}
          <div className="hidden xl:block w-56 2xl:w-72">
            <HeaderSearch />
          </div>

          {/* PWA In-App Install Button (Desktop bar; mobile uses the drawer button) */}
          <PWAInstallButton variant="navbar" className="hidden md:flex" />

          {/* Language Switch */}
          <button
            type="button"
            onClick={() => setLanguage(language === 'en' ? 'ar' : 'en')}
            aria-label={language === 'en' ? 'Switch to Arabic' : 'Switch to English'}
            className="px-2 sm:px-3 hover:bg-white/5 rounded-xl transition-all text-[11px] font-black uppercase tracking-wider text-[#00F0FF] border border-[#00F0FF]/25 flex items-center justify-center shrink-0 h-9 min-[375px]:h-10 min-w-[36px] min-[375px]:min-w-[42px] select-none whitespace-nowrap cursor-pointer"
          >
            <span>{language === 'en' ? 'AR' : 'EN'}</span>
          </button>

          {/* Search trigger on mobile / compact desktop (< 1280px) */}
          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            aria-label={t('nav.search', 'Search')}
            className="xl:hidden p-1.5 min-[375px]:p-2 hover:bg-white/5 rounded-xl transition-colors text-white hover:text-[#00F0FF] shrink-0 h-9 w-9 min-[375px]:h-10 min-[375px]:w-10 flex items-center justify-center cursor-pointer"
          >
            <Search size={18} />
          </button>

          {/* Cart Trigger */}
          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            aria-label={t('common.cart', 'Cart')}
            className="p-1.5 min-[375px]:p-2 hover:bg-white/5 rounded-xl transition-colors text-white hover:text-[#00F0FF] relative shrink-0 h-9 w-9 min-[375px]:h-10 min-[375px]:w-10 flex items-center justify-center cursor-pointer"
          >
            <ShoppingCart size={18} />
            {cartCount > 0 && (
              <span className="absolute top-0.5 end-0.5 min-w-[17px] h-[17px] px-1 bg-[#00F0FF] text-[#0B0B0F] text-[9px] font-black rounded-full flex items-center justify-center border border-[#0B0B0F] tabular-nums">
                {cartCount}
              </span>
            )}
          </button>

          {/* Admin shortcut */}
          {isAdmin && (
            <Link
              to="/admin"
              aria-label={t('nav.admin', 'Admin')}
              className="hidden lg:flex p-2 hover:bg-white/5 rounded-xl transition-colors text-[#00F0FF] shrink-0 h-10 w-10 items-center justify-center"
            >
              <Settings size={18} />
            </Link>
          )}

          {/* Account Profile / Login Shortcut */}
          <Link
            to={user ? '/profile' : '/login'}
            className="hidden lg:flex items-center gap-2 px-2.5 hover:bg-white/5 rounded-xl transition-colors border border-white/10 hover:border-[#00F0FF]/40 shrink-0 h-10"
          >
            {user ? (
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-[#00F0FF] to-[#6C5CE7] flex items-center justify-center text-[10px] font-bold text-white ring-2 ring-[#00F0FF]/20">
                  {(user.email || 'G').charAt(0).toUpperCase()}
                </div>
                <span className="text-xs max-w-[96px] truncate text-gray-200 font-bold uppercase tracking-wider font-mono">
                  {(user.email || 'Gamer').split('@')[0]}
                </span>
              </div>
            ) : (
              <>
                <LogIn size={16} className="text-[#00F0FF]" />
                <span className="text-xs font-bold uppercase tracking-wider text-white">
                  {t('nav.login', 'Login')}
                </span>
              </>
            )}
          </Link>

          {/* Mobile Hamburger Menu Button */}
          <button
            type="button"
            aria-label={isMobileMenuOpen ? t('common.close', 'Close') : 'Menu'}
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            className="lg:hidden relative z-50 p-1.5 min-[375px]:p-2 bg-white/10 hover:bg-white/15 border border-white/15 text-white hover:text-[#00F0FF] shrink-0 h-9 w-9 min-[375px]:h-10 min-[375px]:w-10 flex items-center justify-center select-none rounded-xl transition-colors cursor-pointer"
            onClick={() => setIsMobileMenuOpen((prev) => !prev)}
          >
            {isMobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* Smart Search Modal */}
      <SmartSearch isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />

      {/* Mobile Full Screen Menu Drawer */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <motion.div
            id="mobile-nav-drawer"
            initial={{ y: '-100%', opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '-100%', opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 w-full h-[100dvh] bg-[#0B0B0F] flex flex-col justify-between z-[200] lg:hidden overflow-hidden shadow-2xl"
          >
            {/* Header */}
            <div className="flex-shrink-0 px-4 sm:px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3">
              <Logo storeSettings={storeSettings} compactMobile />
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(false)}
                className="flex items-center gap-1.5 px-3.5 min-h-[42px] bg-white/10 hover:bg-white/15 border border-white/15 text-white hover:text-[#00F0FF] rounded-xl transition-all font-bold text-xs uppercase cursor-pointer shrink-0"
              >
                <X size={16} className="shrink-0" />
                <span>{t('common.close', 'Close')}</span>
              </button>
            </div>

            {/* Scrollable Links Area */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
              {/* Search Trigger */}
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsSearchOpen(true);
                }}
                className="w-full text-xs font-bold uppercase tracking-wider text-[#00F0FF] hover:text-white transition-all min-h-[52px] px-4 border border-[#00F0FF]/25 bg-[#00F0FF]/5 text-start flex items-center justify-between rounded-xl cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Search size={16} className="shrink-0" />
                  <span className="truncate">{t('nav.search_placeholder', 'Search games, cards, hardware...')}</span>
                </div>
                <span className="border border-white/10 rounded-lg px-2 py-0.5 bg-black/40 text-[10px] text-gray-400 font-mono shrink-0">
                  {t('nav.search', 'Search')}
                </span>
              </button>

              {/* Navigation Items */}
              <div className="space-y-2.5">
                {mobileLinks.map((link) => {
                  const isSupport = link.isSupport;
                  let icon = <Info size={18} className="text-gray-400 shrink-0" />;
                  let activeStyles = 'border-white/10 text-white hover:border-[#00F0FF]/30';

                  if (isSupport) {
                    icon = <HelpCircle size={18} className="text-rose-400 shrink-0" />;
                    activeStyles = 'border-rose-500/20 text-rose-400';
                  } else if (link.path === '/') {
                    icon = <Home size={18} className="text-[#00F0FF] shrink-0" />;
                    activeStyles = 'border-[#00F0FF]/20 text-white';
                  } else if (link.path.includes('Hardware')) {
                    icon = <Cpu size={18} className="text-pink-400 shrink-0" />;
                  } else if (link.path.includes('Top')) {
                    icon = <Coins size={18} className="text-amber-400 shrink-0" />;
                  } else if (link.path === '/shop') {
                    icon = <ShoppingBag size={18} className="text-purple-400 shrink-0" />;
                  } else if (link.path === '/contact') {
                    icon = <PhoneCall size={18} className="text-emerald-400 shrink-0" />;
                  } else if (link.path === '/lookup') {
                    icon = <Search size={18} className="text-indigo-400 shrink-0" />;
                  }

                  const commonCls = `w-full flex items-center justify-between min-h-[52px] px-4 bg-[#121316] border rounded-xl transition-all cursor-pointer select-none text-start font-bold tracking-wider text-xs uppercase ${activeStyles}`;

                  return isSupport ? (
                    <button
                      key={link.name}
                      type="button"
                      onClick={() => handleMobileLinkClick(link)}
                      className={commonCls}
                    >
                      <div className="flex items-center gap-3">
                        {icon}
                        <span>{link.name}</span>
                      </div>
                      <ChevronRight size={16} className={`opacity-50 ${isRTL ? 'rotate-180' : ''}`} />
                    </button>
                  ) : (
                    <Link
                      key={link.path}
                      to={link.path}
                      onClick={() => handleMobileLinkClick(link)}
                      className={commonCls}
                    >
                      <div className="flex items-center gap-3">
                        {icon}
                        <span>{link.name}</span>
                      </div>
                      <ChevronRight size={16} className={`opacity-50 ${isRTL ? 'rotate-180' : ''}`} />
                    </Link>
                  );
                })}
              </div>

              {/* Account & Controls inside scrollable body so 320px/short heights never clip */}
              <div className="border-t border-white/10 pt-5 space-y-4">
                {user ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 bg-[#121316] border border-white/10 p-3.5 rounded-xl">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#00F0FF] to-[#6C5CE7] flex items-center justify-center text-sm font-black text-white shrink-0">
                          {(user.email || 'G').charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold uppercase text-white truncate">
                            {(user.email || 'Gamer').split('@')[0]}
                          </div>
                          <div className="text-[11px] text-[#00F0FF] font-mono truncate">{user.email}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="px-3 min-h-[38px] bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-black rounded-lg border border-red-500/25 text-[10px] font-black uppercase transition-all shrink-0 cursor-pointer"
                      >
                        {language === 'ar' ? 'خروج' : 'Log Out'}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <Link
                        to="/profile?tab=profile"
                        onClick={() => setIsMobileMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3.5 min-h-[46px] bg-[#121316] border border-white/10 rounded-xl text-xs font-bold text-white"
                      >
                        <User size={15} className="text-[#00F0FF] shrink-0" />
                        <span>{t('nav.profile', 'Profile')}</span>
                      </Link>

                      <Link
                        to="/profile?tab=orders"
                        onClick={() => setIsMobileMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3.5 min-h-[46px] bg-[#121316] border border-white/10 rounded-xl text-xs font-bold text-white"
                      >
                        <Package size={15} className="text-purple-400 shrink-0" />
                        <span>{language === 'ar' ? 'الطلبات' : 'Orders'}</span>
                      </Link>

                      <Link
                        to="/profile?tab=wishlist"
                        onClick={() => setIsMobileMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3.5 min-h-[46px] bg-[#121316] border border-white/10 rounded-xl text-xs font-bold text-white"
                      >
                        <Heart size={15} className="text-pink-400 shrink-0" />
                        <span>{language === 'ar' ? 'المفضلة' : 'Wishlist'}</span>
                      </Link>

                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileMenuOpen(false);
                          setIsCartOpen(true);
                        }}
                        className="flex items-center gap-2.5 px-3.5 min-h-[46px] bg-[#121316] border border-white/10 rounded-xl text-xs font-bold text-white text-start cursor-pointer"
                      >
                        <ShoppingCart size={15} className="text-amber-400 shrink-0" />
                        <span>{t('common.cart', 'Cart')} ({cartCount})</span>
                      </button>

                      {isAdmin && (
                        <Link
                          to="/admin"
                          onClick={() => setIsMobileMenuOpen(false)}
                          className="col-span-full flex items-center justify-center gap-2 px-3 min-h-[46px] bg-[#00F0FF]/10 border border-[#00F0FF]/25 rounded-xl text-xs font-black uppercase text-[#00F0FF]"
                        >
                          <Settings size={15} />
                          <span>{t('nav.admin', 'Admin Control Panel')}</span>
                        </Link>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <Link
                      to="/login"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="w-full min-h-[48px] bg-[#00F0FF] text-black hover:bg-[#33F3FF] rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all"
                    >
                      <LogIn size={16} />
                      <span>{language === 'ar' ? 'تسجيل الدخول / إنشاء حساب' : 'Login / Register'}</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        setIsCartOpen(true);
                      }}
                      className="w-full min-h-[48px] bg-[#121316] border border-white/10 text-white rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <ShoppingCart size={16} className="text-[#00F0FF]" />
                      <span>{t('common.cart', 'Cart')} ({cartCount})</span>
                    </button>
                  </div>
                )}

                <PWAInstallButton variant="mobile" />

                <div className="flex justify-between items-center bg-[#121316] border border-white/10 px-4 py-3 rounded-xl">
                  <span className="text-xs font-bold text-gray-400">
                    {language === 'ar' ? 'اللغة' : 'Language'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setLanguage(language === 'en' ? 'ar' : 'en');
                      setIsMobileMenuOpen(false);
                    }}
                    className="text-xs font-black uppercase bg-white/5 hover:bg-[#00F0FF]/10 border border-white/10 rounded-lg px-3.5 min-h-[38px] text-[#00F0FF] transition-all cursor-pointer"
                  >
                    {language === 'en' ? 'العربية' : 'English'}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
}
