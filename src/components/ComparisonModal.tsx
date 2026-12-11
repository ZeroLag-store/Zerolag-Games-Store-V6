import { motion, AnimatePresence } from 'motion/react';
import { Link } from 'react-router-dom';
import { X, Minus, Plus, SlidersHorizontal } from 'lucide-react';
import { Product } from '../types';
import { formatPrice } from '../lib/utils';
import {
  computeProductPriceSummary,
  formatPriceRange,
  formatOriginalPriceRange,
} from '../lib/productNormalizer';
import { useLanguage } from '../contexts/LanguageContext';
import { ProductImage } from './ProductImage';

interface ComparisonModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
}

export default function ComparisonModal({ isOpen, onClose, products }: ComparisonModalProps) {
  const { language, t } = useLanguage();
  const isAr = language === 'ar';

  if (!isOpen) return null;

  const specs = [
    { label: isAr ? 'الفئة' : 'Category', key: 'category' },
    { label: isAr ? 'المنصة' : 'Platform', key: 'platform' },
    { label: isAr ? 'السعر الأصلي' : 'Original Price', key: 'originalPrice' },
    { label: isAr ? 'السعر الحالي' : 'Current Price', key: 'finalPrice' },
    {
      label: isAr ? 'الخصم' : 'Discount',
      key: 'discount',
      format: (v: number) => (v > 0 ? `${v}%` : isAr ? 'لا يوجد' : 'None'),
    },
    { label: isAr ? 'الحالة' : 'Availability', key: 'stockStatus' },
  ];

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-6">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-[#0B0B0F]/90 backdrop-blur-md"
        />

        <motion.div
          initial={{ scale: 0.94, opacity: 0, y: 16 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.94, opacity: 0, y: 16 }}
          className="relative w-full max-w-6xl bg-[#151619] border border-white/10 rounded-2xl sm:rounded-[2rem] shadow-[0_40px_90px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col max-h-[90dvh]"
        >
          {/* Header */}
          <div className="p-4 sm:p-6 border-b border-white/10 flex items-center justify-between gap-4 bg-gradient-to-r from-[#00F0FF]/5 to-transparent shrink-0">
            <div className="min-w-0">
              <h2 className="text-xl sm:text-2xl lg:text-3xl font-black uppercase tracking-tight text-white truncate">
                {isAr ? 'مقارنة المنتجات' : 'Product Comparison'}
              </h2>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#00F0FF] mt-0.5">
                {isAr ? 'مقارنة المواصفات والأسعار جنباً إلى جنب' : 'Side-by-side specifications & pricing'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Close comparison'}
              className="w-11 h-11 bg-white/5 hover:bg-white/10 rounded-xl flex items-center justify-center transition-colors border border-white/10 shrink-0 text-white"
            >
              <X size={20} />
            </button>
          </div>

          {/* Grid Content */}
          <div className="flex-1 overflow-auto custom-scrollbar">
            <div className="min-w-[600px] sm:min-w-[760px] p-4 sm:p-7">
              <table className="w-full text-start border-separate border-spacing-x-3 sm:border-spacing-x-4">
                <thead>
                  <tr>
                    <th className="w-36 sm:w-44" />
                    {products.map((product) => {
                      const isHardware = (product.category || '').toLowerCase().includes('hardware');
                      const displayName = isAr && (product as any).nameAr ? (product as any).nameAr : product.name;
                      const summary = computeProductPriceSummary(product);
                      const isAvailable = summary.isAvailable && product.stockStatus !== 'Out of Stock';

                      return (
                        <th key={product.id} className="pb-6 align-top">
                          <div className="space-y-3 text-start">
                            <ProductImage
                              src={product.imageUrl}
                              alt={displayName}
                              fit={isHardware ? 'contain' : 'cover'}
                              aspectRatio="aspect-[2/3]"
                              paddingClassName={isHardware ? 'p-3' : ''}
                              className="rounded-xl border border-white/10"
                            />
                            <div className="space-y-2">
                              <h3 className="text-xs sm:text-sm font-extrabold text-white line-clamp-2 min-h-[2.25rem]">
                                {displayName}
                              </h3>
                              <Link
                                to={`/product/${product.id}`}
                                onClick={onClose}
                                className={`w-full py-2.5 px-3 rounded-xl text-[11px] font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 ${
                                  isAvailable
                                    ? 'bg-[#00F0FF] text-[#0B0B0F] hover:bg-[#33F3FF]'
                                    : 'bg-white/5 text-gray-300 border border-white/10 hover:bg-white/10'
                                }`}
                              >
                                {isAvailable && <SlidersHorizontal size={13} />}
                                <span>
                                  {isAvailable
                                    ? t('product.choose_options', 'Choose Options')
                                    : t('product.unavailable', 'Unavailable')}
                                </span>
                              </Link>
                            </div>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {specs.map((spec, idx) => (
                    <tr key={spec.key} className={idx % 2 === 0 ? 'bg-white/[0.02]' : ''}>
                      <td className="py-3.5 px-3 rounded-s-xl">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                          {spec.label}
                        </span>
                      </td>
                      {products.map((product) => {
                        const summary = computeProductPriceSummary(product);
                        const isAvailable = summary.isAvailable && product.stockStatus !== 'Out of Stock';
                        let value: any = (product as any)[spec.key];

                        if (spec.key === 'originalPrice') {
                          const origRange = formatOriginalPriceRange(summary, formatPrice);
                          value = origRange || formatPriceRange(summary, formatPrice, t('product.unavailable', 'Unavailable'));
                        } else if (spec.key === 'finalPrice') {
                          value = formatPriceRange(summary, formatPrice, t('product.unavailable', 'Unavailable'));
                        } else if (spec.format) {
                          value = spec.format(value);
                        }

                        return (
                          <td key={product.id} className="py-3.5 px-3 text-xs font-bold text-gray-200">
                            {spec.key === 'stockStatus' ? (
                              <span
                                className={`inline-flex items-center gap-1.5 ${
                                  isAvailable ? 'text-emerald-400' : 'text-red-400'
                                }`}
                              >
                                {isAvailable ? (
                                  <Plus size={12} className="rotate-45" />
                                ) : (
                                  <Minus size={12} />
                                )}
                                <span>
                                  {isAvailable
                                    ? t('product.in_stock', 'In Stock')
                                    : t('product.out_of_stock', 'Out of Stock')}
                                </span>
                              </span>
                            ) : (
                              <span className={spec.key === 'finalPrice' ? 'text-[#00F0FF] text-sm sm:text-base font-black tabular-nums' : 'tabular-nums'}>
                                {value || '—'}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  <tr>
                    <td className="py-5 px-3 align-top">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                        {isAr ? 'نظرة عامة' : 'Overview'}
                      </span>
                    </td>
                    {products.map((product) => (
                      <td key={product.id} className="py-5 px-3 align-top">
                        <p className="text-xs text-gray-400 leading-relaxed max-w-[220px] font-normal line-clamp-4">
                          {product.description || '—'}
                        </p>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Footer */}
          <div className="p-4 sm:p-5 border-t border-white/10 bg-[#0B0B0F]/60 flex justify-end shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2.5 bg-white/5 hover:bg-white/10 rounded-xl font-bold uppercase text-xs tracking-wider transition-colors border border-white/10 text-white"
            >
              {isAr ? 'إغلاق المقارنة' : 'Close'}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
