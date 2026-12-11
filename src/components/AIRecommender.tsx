import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Sparkles, Send, Bot, ChevronRight, Gamepad2, BrainCircuit } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiService } from '../lib/apiService';
import { useLanguage } from '../contexts/LanguageContext';

interface RecommendedGame {
  id?: string;
  name: string;
  reason: string;
  matchScore: number;
}

export default function AIRecommender() {
  const { language, isRTL } = useLanguage();
  const isAr = language === 'ar';
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [recommendations, setRecommendations] = useState<RecommendedGame[]>([]);
  const [error, setError] = useState<string | null>(null);

  const handleSuggest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    setLoading(true);
    setError(null);
    setRecommendations([]);

    try {
      const data = await apiService.getRecommendations(input.trim());
      if (data && Array.isArray(data.recommendations)) {
        setRecommendations(data.recommendations);
      } else {
        setRecommendations([]);
      }
    } catch (err: any) {
      console.error('AI recommender error:', err);
      setError(
        isAr
          ? 'حدث خطأ مؤقت. يرجى المحاولة مرة أخرى بعد لحظات.'
          : 'Recommendations are temporarily unavailable. Please try again shortly.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full bg-[#151619] border border-white/10 rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl">
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[420px]">
        {/* Prompt Area */}
        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-between border-b lg:border-b-0 lg:border-e border-white/10 bg-gradient-to-br from-white/[0.02] to-transparent">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-[#00F0FF]/10 border border-[#00F0FF]/20 rounded-full text-[#00F0FF] text-xs font-bold">
              <BrainCircuit size={14} />
              <span>{isAr ? 'مقترح الألعاب الذكي' : 'Smart Game Finder'}</span>
            </div>

            <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight leading-tight text-white">
              {isAr ? 'اكتشف لعبتك' : 'FIND YOUR NEXT'}{' '}
              <span className="text-[#00F0FF]">{isAr ? 'المفضلة القادمة' : 'FAVORITE GAME'}</span>
            </h2>

            <p className="text-gray-400 text-sm max-w-md leading-relaxed">
              {isAr
                ? 'صف نوع الألعاب التي تفضلها أو تجربة تحب خوضها وسنقترح عليك أنسب العناوين.'
                : 'Describe a genre, mood, or title you enjoyed and get tailored game recommendations from our catalog.'}
            </p>
          </div>

          <form onSubmit={handleSuggest} className="mt-8 relative">
            <div className="flex items-center gap-2 sm:gap-3 bg-white/5 border border-white/10 rounded-xl p-1.5 ps-4 focus-within:border-[#00F0FF]/60 transition-colors">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={isAr ? 'أبحث عن لعبة قصة ومغامرات...' : 'Dark story-driven RPG or co-op shooter...'}
                className="flex-1 min-w-0 bg-transparent border-none focus:outline-none text-sm text-white placeholder:text-gray-500 py-2.5"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label={isAr ? 'بحث عن اقتراحات' : 'Get recommendations'}
                className="bg-[#00F0FF] text-[#0B0B0F] w-11 h-11 rounded-lg flex items-center justify-center hover:bg-[#33F3FF] transition-all active:scale-95 disabled:opacity-50 shrink-0"
              >
                {loading ? (
                  <div className="w-4 h-4 border-2 border-[#0B0B0F] border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Send size={16} className={isRTL ? 'rotate-180' : ''} />
                )}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {['Soulslike', 'Open World', 'Co-op Action', 'Sports'].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setInput(tag)}
                  className="text-xs font-semibold px-3 py-1.5 bg-white/5 hover:bg-white/10 rounded-lg text-gray-400 hover:text-[#00F0FF] transition-all border border-white/5 hover:border-[#00F0FF]/30"
                >
                  {tag}
                </button>
              ))}
            </div>
          </form>
        </div>

        {/* Results Area */}
        <div className="lg:col-span-5 bg-[#0B0B0F]/60 p-6 sm:p-8 flex flex-col">
          <div className="flex items-center justify-between mb-6">
            <span className="text-xs font-bold uppercase tracking-wider text-[#00F0FF] flex items-center gap-2">
              <Bot size={14} /> {isAr ? 'النتائج المقترحة' : 'Recommendations'}
            </span>
            <div className="text-xs font-semibold text-gray-500">
              {recommendations.length} {isAr ? 'نتيجة' : 'Matched'}
            </div>
          </div>

          <div className="flex-1 space-y-3">
            <AnimatePresence mode="popLayout">
              {recommendations.length > 0 ? (
                recommendations.map((game, i) => (
                  <motion.div
                    key={game.name}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.08 }}
                    className="p-4 bg-white/5 border border-white/10 rounded-xl hover:border-[#00F0FF]/30 transition-all group"
                  >
                    <div className="flex justify-between items-start gap-2 mb-1.5">
                      <h4 className="font-bold text-white group-hover:text-[#00F0FF] transition-colors">
                        {game.name}
                      </h4>
                      <span className="text-[11px] font-bold text-[#00F0FF] bg-[#00F0FF]/10 px-2 py-0.5 rounded-md border border-[#00F0FF]/20 shrink-0">
                        {game.matchScore}%
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 leading-relaxed line-clamp-2">{game.reason}</p>
                    <Link
                      to={`/shop?q=${encodeURIComponent(game.name)}`}
                      className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-gray-300 hover:text-[#00F0FF] transition-colors"
                    >
                      <span>{isAr ? 'ابحث في المتجر' : 'Search in Store'}</span>
                      <ChevronRight size={12} className={isRTL ? 'rotate-180' : ''} />
                    </Link>
                  </motion.div>
                ))
              ) : loading ? (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-3 py-14">
                  <Sparkles className="text-[#00F0FF]" size={28} />
                  <p className="text-xs font-bold text-gray-400">
                    {isAr ? 'جاري البحث عن أفضل الاقتراحات...' : 'Finding matching titles...'}
                  </p>
                </div>
              ) : error ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-14">
                  <p className="text-xs font-medium text-red-400">{error}</p>
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-3 py-14 text-gray-500">
                  <Gamepad2 size={36} />
                  <p className="text-xs font-semibold">
                    {isAr ? 'أدخل تفضيلاتك للبدء' : 'Enter a prompt above to see recommendations'}
                  </p>
                </div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
