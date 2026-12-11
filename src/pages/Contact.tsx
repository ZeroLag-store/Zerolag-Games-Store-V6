import React, { useState } from 'react';
import { Mail, Phone, MapPin, MessageSquare, Facebook, Instagram, CheckCircle2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../App';
import { useLanguage } from '../contexts/LanguageContext';

export default function Contact() {
  const { storeSettings, showToast } = useAuth();
  const { language } = useLanguage();
  const isAr = language === 'ar';

  const [name, setName] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [subject, setSubject] = useState('Order Support');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  const phone = storeSettings?.phone || '01114763125';
  const email = storeSettings?.email || 'zerolag0000@gmail.com';
  const address = storeSettings?.address || "City Star's Tower Mall, 6 October City, Egypt";
  const mapsLink = storeSettings?.googleMapsLink || 'https://maps.google.com/?q=6+October+CityStar+Mall+Tower+3';
  const waNum = storeSettings?.whatsApp || '01114763125';
  const cleanWa = waNum.startsWith('0') ? '2' + waNum : waNum.startsWith('+') ? waNum.slice(1) : '2' + waNum;

  const contactInfo = [
    {
      icon: <Phone className="text-[#00F0FF]" size={20} />,
      label: isAr ? 'الهاتف وواتساب' : 'Phone & WhatsApp',
      value: phone,
      link: `https://wa.me/${cleanWa}`,
      dir: 'ltr' as const,
    },
    {
      icon: <Mail className="text-[#00F0FF]" size={20} />,
      label: isAr ? 'البريد الإلكتروني' : 'Email Support',
      value: email,
      link: `mailto:${email}`,
      dir: 'ltr' as const,
    },
    {
      icon: <MapPin className="text-[#00F0FF]" size={20} />,
      label: isAr ? 'عنوان المتجر' : 'Store Location',
      value: address,
      link: mapsLink,
      dir: undefined,
    },
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !emailInput.trim() || !message.trim()) {
      showToast(isAr ? 'يرجى ملء جميع الحقول المطلوبة' : 'Please fill out all required fields');
      return;
    }
    const waText = encodeURIComponent(
      `Contact Inquiry [${subject}]\nName: ${name.trim()}\nEmail: ${emailInput.trim()}\nMessage: ${message.trim()}`
    );
    setSent(true);
    showToast(isAr ? 'تم تجهيز رسالتك بنجاح' : 'Message prepared for support team');
    window.open(`https://wa.me/${cleanWa}?text=${waText}`, '_blank');
  };

  return (
    <div className="zl-container pt-8 sm:pt-12 pb-16 sm:pb-24 space-y-12 lg:space-y-16">
      <div className="text-center space-y-3 sm:space-y-4">
        <motion.h1
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-3xl sm:text-5xl lg:text-6xl font-black uppercase tracking-tight"
        >
          {isAr ? 'تواصل' : 'GET IN'}{' '}
          <span className="text-[#00F0FF]">{isAr ? 'معنا' : 'TOUCH'}</span>
        </motion.h1>
        <p className="text-gray-400 text-xs sm:text-sm font-semibold max-w-xl mx-auto leading-relaxed">
          {isAr
            ? 'فريق دعم متخصص لمساعدتك في الطلبات والتفعيل وخدمة ما بعد البيع.'
            : 'Dedicated support for orders, activation assistance, and hardware inquiries.'}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-start">
        {/* Contact Info Cards */}
        <div className="space-y-5 min-w-0 text-start">
          <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight">
            {isAr ? 'قنوات الدعم المباشر' : 'Direct Support'}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {contactInfo.map((item, i) => (
              <a
                key={i}
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                className="p-5 sm:p-6 bg-[#121316] rounded-2xl border border-white/10 hover:border-[#00F0FF]/40 transition-all group min-w-0"
              >
                <div className="w-11 h-11 bg-white/5 rounded-xl flex items-center justify-center mb-4">
                  {item.icon}
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-bold uppercase tracking-wider text-gray-400">{item.label}</div>
                  <div dir={item.dir} className="text-sm sm:text-base font-bold text-white break-words">
                    {item.value}
                  </div>
                </div>
              </a>
            ))}

            <div className="p-5 sm:p-6 bg-[#121316] rounded-2xl border border-white/10 flex flex-col justify-center items-center gap-4 text-center">
              <div className="space-y-1">
                <div className="text-xs font-bold uppercase tracking-wider text-[#00F0FF]">
                  {isAr ? 'تابعنا' : 'Follow Us'}
                </div>
                <div className="text-sm font-bold text-white">
                  {isAr ? 'مجتمع ZeroLag' : 'Join the community'}
                </div>
              </div>
              <div className="flex gap-3">
                <a
                  href={storeSettings?.facebook || 'https://facebook.com/zerolag.games'}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Facebook"
                  className="w-11 h-11 flex items-center justify-center bg-white/5 rounded-full hover:bg-[#1877F2] transition-colors"
                >
                  <Facebook size={18} />
                </a>
                <a
                  href={
                    storeSettings?.instagram
                      ? `https://instagram.com/${storeSettings.instagram.replace('@', '')}`
                      : 'https://instagram.com/zerolag_games'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Instagram"
                  className="w-11 h-11 flex items-center justify-center bg-white/5 rounded-full hover:bg-[#E4405F] transition-colors"
                >
                  <Instagram size={18} />
                </a>
                <a
                  href={`https://wa.me/${cleanWa}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="WhatsApp"
                  className="w-11 h-11 flex items-center justify-center bg-white/5 rounded-full hover:bg-[#25D366] transition-colors"
                >
                  <MessageSquare size={18} />
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Contact Form */}
        <div className="bg-[#121316] p-5 sm:p-8 lg:p-10 rounded-2xl sm:rounded-3xl border border-white/10 space-y-6 min-w-0 text-start">
          <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight">
            {isAr ? 'أرسل رسالة' : 'Send a Message'}
          </h2>

          {sent && (
            <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-center gap-3 text-xs text-emerald-300 font-semibold">
              <CheckCircle2 size={18} className="shrink-0" />
              <span>
                {isAr
                  ? 'تم فتح محادثة واتساب مع تفاصيل رسالتك.'
                  : 'Your inquiry has been routed to our WhatsApp support desk.'}
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-400 block">
                  {isAr ? 'الاسم الكامل' : 'Your Name'}
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-3 px-4 text-sm text-white focus:outline-none focus:border-[#00F0FF]/50 transition-colors"
                  placeholder={isAr ? 'أحمد محمد' : 'Ahmed Hassan'}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-400 block">
                  {isAr ? 'البريد الإلكتروني' : 'Email Address'}
                </label>
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-3 px-4 text-sm text-white focus:outline-none focus:border-[#00F0FF]/50 transition-colors"
                  placeholder="name@example.com"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-400 block">
                {isAr ? 'الموضوع' : 'Subject'}
              </label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-3 px-4 text-sm text-white focus:outline-none focus:border-[#00F0FF]/50 transition-colors"
              >
                <option value="Order Support">{isAr ? 'دعم الطلبات' : 'Order Support'}</option>
                <option value="Account Issues">{isAr ? 'تفعيل الحسابات' : 'Account Issues'}</option>
                <option value="Partnership">{isAr ? 'شراكات وتعاون' : 'Partnership'}</option>
                <option value="Other">{isAr ? 'استفسار عام' : 'Other'}</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-400 block">
                {isAr ? 'تفاصيل الرسالة' : 'Message'}
              </label>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-3 px-4 text-sm text-white focus:outline-none focus:border-[#00F0FF]/50 transition-colors"
                placeholder={isAr ? 'كيف يمكننا مساعدتك؟' : 'How can we help you today?'}
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[48px] py-3.5 bg-[#00F0FF] hover:bg-[#33F3FF] text-[#0B0B0F] font-black uppercase tracking-wider text-xs rounded-xl transition-colors shadow-[0_0_20px_rgba(0,240,255,0.2)] cursor-pointer"
            >
              {isAr ? 'إرسال الرسالة' : 'Send Message'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
