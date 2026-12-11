import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Trash2, ShoppingBag, ArrowRight, Plus, Minus, Truck } from 'lucide-react';
import { useAuth } from '../App';
import { useLanguage } from '../contexts/LanguageContext';
import { formatPrice } from '../lib/utils';
import { formatItemVersion } from '../lib/productNormalizer';
import { ProductImage } from './ProductImage';
import { Link } from 'react-router-dom';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function CartDrawer({ isOpen, onClose }: CartDrawerProps) {
  const { cart, removeFromCart, clearCart, updateQuantity } = useAuth();
  const { t, language, isRTL } = useLanguage();

  // Scroll lock when drawer is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  // ESC key listener to dismiss drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const total = cart.reduce((acc, item) => {
    const finalPrice = item.discount > 0 ? item.price * (1 - item.discount / 100) : item.price;
    return acc + (finalPrice * (item.quantity || 1));
  }, 0);

  const subtotalBeforeDiscount = cart.reduce((acc, item) => {
    return acc + (item.price * (item.quantity || 1));
  }, 0);

  const totalDiscount = subtotalBeforeDiscount - total;
  const itemCount = cart.reduce((acc, item) => acc + (item.quantity || 1), 0);
  const hasHardware = cart.some(item => item.category === 'Hardware');

  const getVersionLabel = (item: any) => {
    if (typeof item === 'object' && item !== null) {
      return formatItemVersion(item);
    }
    return formatItemVersion({ selectedSlotType: item });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[200]">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
          />

          {/* Side Drawer Container */}
          <motion.div
            initial={{ x: isRTL ? '-100%' : '100%' }}
            animate={{ x: 0 }}
            exit={{ x: isRTL ? '-100%' : '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 260 }}
            className={`fixed top-0 bottom-0 ${isRTL ? 'left-0' : 'right-0'} h-full w-full sm:max-w-md bg-[#121316] ${
              isRTL ? 'border-r' : 'border-l'
            } border-white/10 z-[201] shadow-2xl flex flex-col overflow-hidden`}
          >
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-white/10 flex items-center justify-between shrink-0 bg-[#0A0B0E]">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="w-10 h-10 flex items-center justify-center bg-white/5 hover:bg-white/10 border border-white/10 text-white hover:text-[#00F0FF] rounded-xl transition-all"
                  aria-label={t('common.close', 'Close')}
                >
                  <X size={18} />
                </button>

                <div>
                  <h2 className="text-sm sm:text-base font-bold text-white">
                    {t('cart.title', 'Shopping Cart')}
                  </h2>
                  <p className="text-[11px] text-gray-400 font-medium">
                    {itemCount} {t('nav.items', 'items')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[#00F0FF]/10 border border-[#00F0FF]/20 rounded-lg text-[#00F0FF] text-xs font-bold">
                <ShoppingBag size={14} />
              </div>
            </div>

            {/* Scrollable Items Container */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {cart.length === 0 ? (
                <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center p-6 space-y-4">
                  <div className="w-16 h-16 bg-white/5 border border-white/10 rounded-full flex items-center justify-center text-gray-500">
                    <ShoppingBag size={28} className="text-gray-400" />
                  </div>
                  <div className="space-y-1 max-w-xs">
                    <h3 className="font-bold text-white text-base">
                      {t('cart.empty', 'Your cart is empty')}
                    </h3>
                    <p className="text-gray-400 text-xs leading-relaxed">
                      {t('cart.empty_desc', 'Explore our catalog and add digital games or gift cards to your cart.')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-6 py-2.5 bg-[#00F0FF] hover:bg-[#33F3FF] text-[#0B0B0F] rounded-xl font-bold text-xs transition-all shadow-md"
                  >
                    {t('cart.start_shopping', 'Start Shopping')}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {cart.map((item) => {
                    const finalPrice = item.discount > 0 ? item.price * (1 - item.discount / 100) : item.price;
                    const itemDisplayName = language === 'ar' && item.nameAr ? item.nameAr : item.name;

                    return (
                      <div
                        key={item.id}
                        className="p-3.5 bg-white/[0.02] border border-white/5 hover:border-white/15 rounded-xl flex flex-col gap-3 transition-colors"
                      >
                        <div className="flex gap-3">
                          {/* Image */}
                          <ProductImage
                            src={item.imageUrl}
                            alt={itemDisplayName}
                            fit={(item.category || '').toLowerCase().includes('hardware') ? 'contain' : 'cover'}
                            compact
                            aspectRatio="w-12 aspect-[2/3]"
                            paddingClassName={(item.category || '').toLowerCase().includes('hardware') ? 'p-1' : ''}
                            className="rounded-lg border border-white/10 shrink-0"
                          />

                          {/* Info */}
                          <div className="flex-1 min-w-0 flex flex-col justify-between">
                            <div>
                              <h4 className="font-bold text-white text-xs leading-snug line-clamp-2">
                                {itemDisplayName}
                              </h4>
                              <div className="flex items-center gap-1.5 text-[10px] text-gray-400 mt-1">
                                <span>{item.platform || 'Multi'}</span>
                                <span>·</span>
                                <span className="text-[#00F0FF]">{getVersionLabel(item)}</span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Controls: Quantity & Price */}
                        <div className="flex items-center justify-between border-t border-white/5 pt-2.5">
                          {/* Quantity stepper */}
                          <div className="flex items-center bg-[#08090C] border border-white/10 rounded-lg h-9 px-1">
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.id, (item.quantity || 1) - 1)}
                              className="w-7 h-7 flex items-center justify-center text-gray-400 hover:text-white rounded transition-colors"
                              aria-label="Decrease quantity"
                            >
                              <Minus size={12} />
                            </button>
                            <span className="w-7 text-center text-xs font-bold text-white font-mono">
                              {item.quantity || 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.id, (item.quantity || 1) + 1)}
                              className="w-7 h-7 flex items-center justify-center text-gray-400 hover:text-white rounded transition-colors"
                              aria-label="Increase quantity"
                            >
                              <Plus size={12} />
                            </button>
                          </div>

                          {/* Price & Remove Button */}
                          <div className="flex items-center gap-3">
                            <div className="text-right rtl:text-left">
                              <div className="text-xs font-black text-white tabular-nums">
                                {formatPrice(finalPrice * (item.quantity || 1))}
                              </div>
                              {item.discount > 0 && (
                                <div className="text-[10px] text-gray-500 line-through tabular-nums">
                                  {formatPrice(item.price * (item.quantity || 1))}
                                </div>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => removeFromCart(item.id)}
                              className="w-8 h-8 flex items-center justify-center bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg transition-colors"
                              title={t('cart.remove', 'Remove')}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {/* Hardware delivery notice */}
                  {hasHardware && (
                    <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-xs flex items-center gap-2">
                      <Truck size={16} className="shrink-0" />
                      <span>{language === 'ar' ? 'طلبك يتضمن أجهزة تتطلب شحناً فعلياً إلى عنوانك.' : 'Your order includes physical hardware requiring delivery.'}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Summary & Checkout Button */}
            {cart.length > 0 && (
              <div className="p-4 sm:p-5 border-t border-white/10 bg-[#0A0B0E] space-y-3 shrink-0">
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between items-center text-gray-400">
                    <span>{t('cart.subtotal', 'Subtotal')}</span>
                    <span className="font-bold text-white tabular-nums">{formatPrice(subtotalBeforeDiscount)}</span>
                  </div>

                  {totalDiscount > 0 && (
                    <div className="flex justify-between items-center text-emerald-400">
                      <span>{t('cart.discount', 'Discount')}</span>
                      <span className="font-bold tabular-nums">-{formatPrice(totalDiscount)}</span>
                    </div>
                  )}

                  <div className="border-t border-white/5 pt-2 flex justify-between items-center">
                    <span className="font-bold text-white">{t('cart.total', 'Total')}</span>
                    <span className="text-base font-black text-[#00F0FF] tabular-nums">
                      {formatPrice(total)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <Link
                    to="/checkout"
                    onClick={onClose}
                    className="w-full h-11 bg-[#00F0FF] hover:bg-[#33F3FF] text-[#0B0B0F] rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer"
                  >
                    <span>{t('cart.checkout', 'Proceed to Checkout')}</span>
                    <ArrowRight size={14} className={isRTL ? 'rotate-180' : ''} />
                  </Link>

                  <button
                    type="button"
                    onClick={clearCart}
                    className="w-full py-2 text-gray-500 hover:text-red-400 text-[11px] font-medium transition-colors"
                  >
                    {t('cart.clear', 'Clear Cart')}
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
