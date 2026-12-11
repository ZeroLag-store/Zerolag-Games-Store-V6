import { Trophy, ShieldCheck, Zap, Heart, Users, Star, Gamepad2 } from 'lucide-react';
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';
import Logo from '../components/Logo';
import { useLanguage } from '../contexts/LanguageContext';

export default function About() {
  const { language } = useLanguage();
  const isAr = language === 'ar';

  return (
    <div className="zl-container py-8 sm:py-12 space-y-14 lg:space-y-20 pb-20">
      {/* Hero */}
      <div className="text-center space-y-4 sm:space-y-5 max-w-3xl mx-auto">
        <motion.h1
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-3xl sm:text-5xl lg:text-6xl font-black uppercase tracking-tight"
        >
          {isAr ? 'قصة' : 'THE'}{' '}
          <span className="text-[#00F0FF]">ZEROLAG</span>{' '}
          {isAr ? 'للألعاب' : 'STORY'}
        </motion.h1>
        <p className="text-gray-400 text-sm sm:text-base lg:text-lg leading-relaxed">
          {isAr
            ? 'انطلقت ZeroLag Games Store في مصر لتوفير الألعاب الرقمية والاشتراكات والبطاقات بأعلى موثوقية وتسليم فوري دون تعقيد.'
            : 'Born from a passion for seamless gaming experiences, ZeroLag Games Store was founded in Egypt to deliver verified digital games, subscriptions, and hardware without wait or hassle.'}
        </p>
      </div>

      {/* Philosophy Showcase */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-14 items-center">
        {/* Clean Brand Showcase Panel (replaces external third-party photo URL) */}
        <div className="relative aspect-video rounded-2xl sm:rounded-3xl overflow-hidden border border-white/10 bg-gradient-to-br from-[#121622] via-[#0F111A] to-[#0B0B0F] flex flex-col items-center justify-center p-8 text-center">
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-20 bg-[linear-gradient(to_right,rgba(255,255,255,0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.06)_1px,transparent_1px)] bg-[size:28px_28px]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,240,255,0.16),transparent_65%)]"
          />
          <div className="relative z-10 space-y-4 flex flex-col items-center">
            <div className="w-16 h-16 rounded-2xl bg-[#00F0FF]/10 border border-[#00F0FF]/30 flex items-center justify-center text-[#00F0FF]">
              <Gamepad2 size={34} />
            </div>
            <Logo size={36} />
            <p className="text-xs sm:text-sm text-gray-300 max-w-sm">
              {isAr
                ? 'منصة ألعاب متكاملة في مصر للألعاب الرقمية وبطاقات الشحن والهاردوير الأصلي.'
                : 'Egypt’s dedicated gaming store for instant digital accounts, gift cards, and genuine hardware.'}
            </p>
          </div>
        </div>

        <div className="space-y-6 text-start">
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black uppercase tracking-tight">
            {isAr ? 'لماذا يختارنا اللاعبون؟' : 'Why Gamers Choose Us'}
          </h2>
          <div className="space-y-5">
            {[
              {
                icon: <Zap className="text-[#00F0FF]" size={20} />,
                title: isAr ? 'تسليم فوري وسريع' : 'Instant Dispatch',
                desc: isAr
                  ? 'لا داعي للانتظار الطويل؛ يتم تجهيز وتوصيل بيانات طلبك بأسرع وقت.'
                  : 'No long queues or waiting. Verified digital keys and account details arrive promptly.',
              },
              {
                icon: <ShieldCheck className="text-[#00F0FF]" size={20} />,
                title: isAr ? 'ضمان موثوق لمدة عام' : 'Trusted 1-Year Warranty',
                desc: isAr
                  ? 'جميع حساباتنا الرقمية محمية بضمان شامل لحماية تجربتك.'
                  : 'Every digital account includes comprehensive 1-year warranty protection and recovery support.',
              },
              {
                icon: <Heart className="text-[#00F0FF]" size={20} />,
                title: isAr ? 'من لاعبين إلى لاعبين' : 'Gamers for Gamers',
                desc: isAr
                  ? 'فريقنا يشاركك نفس الشغف ويفهم احتياجاتك لتقديم أفضل دعم فني.'
                  : 'We play the titles we sell and support every customer step by step.',
              },
            ].map((item, i) => (
              <div key={i} className="flex gap-4">
                <div className="w-11 h-11 bg-white/5 rounded-xl flex items-center justify-center shrink-0 border border-white/10">
                  {item.icon}
                </div>
                <div className="space-y-1">
                  <h4 className="font-bold text-white text-sm sm:text-base">{item.title}</h4>
                  <p className="text-xs sm:text-sm text-gray-400 leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="bg-[#121316] rounded-2xl sm:rounded-3xl border border-white/10 p-6 sm:p-10 lg:p-14 grid grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-10 text-center">
        {[
          { label: isAr ? 'لاعبون سعداء' : 'Satisfied Gamers', value: '10K+', icon: <Users size={22} /> },
          { label: isAr ? 'منتجات رقمية' : 'Digital Products', value: '500+', icon: <Trophy size={22} /> },
          { label: isAr ? 'دعم متواصل' : 'Support Rate', value: '100%', icon: <Zap size={22} /> },
          { label: isAr ? 'تقييم العملاء' : 'Customer Rating', value: '4.9/5', icon: <Star size={22} /> },
        ].map((stat, i) => (
          <div key={i} className="space-y-3">
            <div className="w-11 h-11 bg-[#00F0FF]/10 rounded-xl flex items-center justify-center mx-auto text-[#00F0FF]">
              {stat.icon}
            </div>
            <div className="space-y-1">
              <div className="text-2xl sm:text-3xl font-black text-white tabular-nums">{stat.value}</div>
              <div className="text-xs font-bold uppercase tracking-wider text-gray-400">{stat.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* CTA */}
      <div className="text-center space-y-5 py-4 sm:py-8">
        <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight">
          {isAr ? 'جاهز لبدء مغامرتك القادمة؟' : 'Ready to Level Up?'}
        </h2>
        <div className="flex justify-center">
          <Link
            to="/shop"
            className="px-8 py-3.5 bg-[#00F0FF] hover:bg-[#33F3FF] text-[#0B0B0F] font-black uppercase tracking-wider text-xs rounded-xl transition-colors"
          >
            {isAr ? 'تصفح المتجر' : 'Browse Store'}
          </Link>
        </div>
      </div>
    </div>
  );
}
