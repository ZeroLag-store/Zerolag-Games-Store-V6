import React, { useState, useEffect } from 'react';
import { db, OperationType, handleFirestoreError } from '../firebase';
import { collection, query, where, orderBy, getDocs, addDoc, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../App';
import { useLanguage } from '../contexts/LanguageContext';
import { Star, Send, User, Clock, ShieldCheck, MessageSquare } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface Review {
  id: string;
  userName: string;
  rating: number;
  comment: string;
  createdAt: any;
  isVerified?: boolean;
}

function formatReviewDate(createdAt: any, locale: string): string {
  if (!createdAt) return locale === 'ar' ? 'حديثاً' : 'Recently';
  try {
    if (typeof createdAt?.seconds === 'number') {
      return new Date(createdAt.seconds * 1000).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US');
    }
    const parsed = new Date(createdAt);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US');
    }
  } catch (_) {}
  return locale === 'ar' ? 'حديثاً' : 'Recently';
}

export default function ReviewSection({ productId }: { productId: string }) {
  const { user, showToast } = useAuth();
  const { language, isRTL } = useLanguage();
  const isAr = language === 'ar';

  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const fetchReviews = async () => {
      setLoading(true);
      try {
        const q = query(
          collection(db, 'reviews'),
          where('productId', '==', productId),
          orderBy('createdAt', 'desc')
        );
        const snapshot = await getDocs(q);
        setReviews(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Review)));
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };

    fetchReviews();
  }, [productId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      showToast(isAr ? 'يرجى تسجيل الدخول لإضافة تقييم' : 'Sign in to leave a review');
      return;
    }
    if (!newComment.trim()) return;

    setSubmitting(true);
    try {
      const reviewData = {
        productId,
        userId: user.uid,
        userName: user.displayName || (user.email || 'Gamer').split('@')[0],
        rating: newRating,
        comment: newComment.trim(),
        createdAt: serverTimestamp(),
        isVerified: true
      };

      const docRef = await addDoc(collection(db, 'reviews'), reviewData);

      const newReview: Review = {
        id: docRef.id,
        ...reviewData,
        createdAt: { seconds: Math.floor(Date.now() / 1000) }
      };

      setReviews(prev => [newReview, ...prev]);
      setNewComment('');
      setNewRating(5);
      showToast(isAr ? 'تم نشر تقييمك بنجاح' : 'Your review has been published');
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'reviews');
    } finally {
      setSubmitting(false);
    }
  };

  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length).toFixed(1)
      : '5.0';

  return (
    <div className="space-y-8 sm:space-y-10">
      {/* Section Header & Score Summary */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 sm:gap-6">
        <div className="space-y-2.5">
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black uppercase tracking-tight text-white">
            {isAr ? 'تقييمات' : 'CUSTOMER'}{' '}
            <span className="text-[#00F0FF]">{isAr ? 'اللاعبين' : 'REVIEWS'}</span>
          </h2>
          <div className="w-16 h-1 bg-[#00F0FF] rounded-full" />
        </div>

        <div className="flex items-center gap-4 bg-[#121316] px-5 py-3 rounded-2xl border border-white/10 self-start sm:self-auto">
          <div className="text-2xl sm:text-3xl font-black text-[#00F0FF] tabular-nums">
            {avgRating}
          </div>
          <div className="space-y-1">
            <div className="flex gap-0.5 text-[#00F0FF]">
              {[...Array(5)].map((_, i) => (
                <Star key={i} size={12} fill="currentColor" />
              ))}
            </div>
            <div className="text-xs font-semibold text-gray-400">
              {reviews.length} {isAr ? 'تقييم' : reviews.length === 1 ? 'Review' : 'Reviews'}
            </div>
          </div>
        </div>
      </div>

      {/* Main Split: Reviews Feed + Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
        {/* Reviews List */}
        <div className="lg:col-span-7 space-y-4">
          {loading ? (
            [...Array(2)].map((_, i) => (
              <div key={i} className="h-32 bg-[#121316] border border-white/5 rounded-2xl animate-pulse" />
            ))
          ) : reviews.length > 0 ? (
            <AnimatePresence mode="popLayout">
              {reviews.map((review, i) => (
                <motion.div
                  key={review.id}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                  className="bg-[#121316] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-3.5"
                >
                  <div className="flex flex-wrap justify-between items-start gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-gray-400 border border-white/10 shrink-0">
                        <User size={18} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-white flex items-center gap-2 flex-wrap">
                          <span className="truncate">{review.userName}</span>
                          {review.isVerified && (
                            <span className="inline-flex items-center gap-1 text-[#00F0FF] text-[10px] font-bold border border-[#00F0FF]/25 px-2 py-0.5 rounded-full bg-[#00F0FF]/10">
                              <ShieldCheck size={11} />
                              {isAr ? 'مشتري موثق' : 'Verified Buyer'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-medium text-gray-500 flex items-center gap-1.5 mt-0.5">
                          <Clock size={11} />
                          <span>{formatReviewDate(review.createdAt, language)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex gap-1 shrink-0">
                      {[...Array(5)].map((_, idx) => (
                        <Star
                          key={idx}
                          size={14}
                          fill={idx < review.rating ? '#00F0FF' : 'none'}
                          className={idx < review.rating ? 'text-[#00F0FF]' : 'text-gray-700'}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-sm text-gray-300 leading-relaxed">
                    {review.comment}
                  </p>
                </motion.div>
              ))}
            </AnimatePresence>
          ) : (
            <div className="py-14 px-6 text-center border border-dashed border-white/10 rounded-2xl bg-[#121316]/60 space-y-3">
              <div className="w-12 h-12 mx-auto rounded-full bg-white/5 flex items-center justify-center text-gray-500">
                <MessageSquare size={22} />
              </div>
              <p className="text-sm font-semibold text-gray-300">
                {isAr ? 'لا توجد تقييمات حتى الآن.' : 'No reviews yet.'}
              </p>
              <p className="text-xs text-gray-500">
                {isAr ? 'كن أول من يشارك تجربته مع هذا المنتج.' : 'Be the first gamer to share your experience with this title.'}
              </p>
            </div>
          )}
        </div>

        {/* Submit Review Form */}
        <div className="lg:col-span-5 lg:sticky lg:top-28 bg-[#121316] border border-white/10 rounded-2xl p-5 sm:p-7 space-y-6 relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[#00F0FF]/40 to-transparent" />

          <div className="space-y-1.5">
            <h3 className="text-lg font-extrabold text-white">
              {isAr ? 'أضف تقييمك' : 'Write a Review'}
            </h3>
            <p className="text-xs text-gray-400 leading-relaxed">
              {isAr
                ? 'شارك تجربتك مع اللاعبين الآخرين وساعدهم في الاختيار.'
                : 'Share your experience with activation speed and gameplay quality.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-gray-400 block">
                {isAr ? 'التقييم' : 'Rating'}
              </label>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setNewRating(star)}
                    aria-label={`${star} stars`}
                    className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all border ${
                      newRating >= star
                        ? 'bg-[#00F0FF]/15 border-[#00F0FF]/40 text-[#00F0FF]'
                        : 'bg-white/5 border-white/10 text-gray-500 hover:border-white/25'
                    }`}
                  >
                    <Star size={18} fill={newRating >= star ? 'currentColor' : 'none'} />
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-gray-400 block">
                {isAr ? 'رأيك في المنتج' : 'Your Review'}
              </label>
              <textarea
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder={isAr ? 'اكتب تعليقك هنا...' : 'Share details on activation, delivery, and gameplay...'}
                className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl p-3.5 text-sm text-white placeholder:text-gray-600 focus:outline-none focus:border-[#00F0FF]/60 transition-all min-h-[120px] resize-y"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !newComment.trim() || !user}
              className="w-full min-h-[46px] py-3 px-4 bg-[#00F0FF] text-[#0B0B0F] rounded-xl font-bold uppercase tracking-wider text-xs flex items-center justify-center gap-2 hover:bg-[#33F3FF] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <div className="w-4 h-4 border-2 border-[#0B0B0F] border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>{isAr ? 'نشر التقييم' : 'Submit Review'}</span>
                  <Send size={14} className={isRTL ? 'rotate-180' : ''} />
                </>
              )}
            </button>

            {!user && (
              <p className="text-xs text-center font-medium text-amber-400/90">
                {isAr ? 'يجب تسجيل الدخول لإرسال تقييمك.' : 'Please sign in to submit a customer review.'}
              </p>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
