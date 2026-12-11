import { motion } from 'motion/react';
import { useAuth } from '../App';
import { useLanguage } from '../contexts/LanguageContext';
import { X, Scale, ArrowRight } from 'lucide-react';
import { useState } from 'react';
import ComparisonModal from './ComparisonModal';
import { ProductImage } from './ProductImage';

export default function ComparisonBar() {
  const { compareList, toggleCompare, clearCompare } = useAuth();
  const { language, isRTL } = useLanguage();
  const isAr = language === 'ar';
  const [isModalOpen, setIsModalOpen] = useState(false);

  if (compareList.length === 0) return null;

  return (
    <>
      <motion.div
        initial={{ y: 100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 100, opacity: 0 }}
        className="fixed bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 z-[150] w-[calc(100%-1rem)] sm:w-[calc(100%-2rem)] max-w-2xl"
      >
        <div className="bg-[#151619]/95 backdrop-blur-xl border border-white/10 rounded-2xl p-3 sm:p-4 shadow-[0_20px_50px_rgba(0,0,0,0.6)] flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-5">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide max-w-full">
            {compareList.map((product) => (
              <motion.div
                layout
                key={product.id}
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="relative group shrink-0"
              >
                <ProductImage
                  src={product.imageUrl}
                  alt={product.name}
                  compact
                  aspectRatio="w-11 h-11"
                  paddingClassName="p-1"
                  className="rounded-xl border border-white/15 shadow-lg"
                />
                <button
                  type="button"
                  onClick={() => toggleCompare(product)}
                  aria-label={isAr ? 'إزالة من المقارنة' : 'Remove from comparison'}
                  className="absolute -top-1.5 -end-1.5 w-5 h-5 flex items-center justify-center bg-red-500 text-white rounded-full opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shadow-md"
                >
                  <X size={11} />
                </button>
              </motion.div>
            ))}
          </div>

          <div className="flex-1 min-w-[140px]">
            <h4 className="text-[11px] font-black uppercase tracking-wider text-[#00F0FF] mb-0.5">
              {isAr ? `مقارنة المنتجات (${compareList.length}/4)` : `Compare (${compareList.length}/4)`}
            </h4>
            <p className="text-[11px] text-gray-400 font-medium truncate">
              {compareList.length === 1
                ? isAr
                  ? 'أضف منتجاً آخر للمقارنة'
                  : 'Add one more item to compare'
                : isAr
                ? 'جاهز لعرض المقارنة'
                : 'Ready to compare specs'}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={clearCompare}
              className="px-2.5 py-2 text-[11px] font-bold uppercase tracking-wider text-gray-400 hover:text-white transition-colors"
            >
              {isAr ? 'مسح' : 'Clear'}
            </button>
            <button
              type="button"
              disabled={compareList.length < 2}
              onClick={() => setIsModalOpen(true)}
              className="bg-[#00F0FF] text-[#0B0B0F] px-4 py-2.5 rounded-xl font-black uppercase text-[11px] tracking-wider flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[#33F3FF] transition-all active:scale-95"
            >
              <Scale size={14} />
              <span>{isAr ? 'قارن الآن' : 'Compare Now'}</span>
              <ArrowRight size={14} className={isRTL ? 'rotate-180' : ''} />
            </button>
          </div>
        </div>
      </motion.div>

      <ComparisonModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        products={compareList}
      />
    </>
  );
}
