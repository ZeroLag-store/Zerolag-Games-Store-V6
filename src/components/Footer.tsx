import React from 'react';
import { Link } from 'react-router-dom';
import { Facebook, Instagram, Phone, MapPin, Mail, MessageSquare } from 'lucide-react';
import { useAuth } from '../App';
import { useLanguage } from '../contexts/LanguageContext';
import Logo from './Logo';
import PWAInstallButton from './PWAInstallButton';

export default function Footer() {
  const { storeSettings } = useAuth();
  const { t, language } = useLanguage();

  const storeDesc = language === 'ar'
    ? 'متجر زيرو لاق هو وجهتك الأولى في مصر والشرق الأوسط للحسابات الرقمية الرسمية وبطاقات الهدايا واشتراكات الألعاب مع تسليم فوري وضمان كامل لمدة عام.'
    : (storeSettings?.storeDescription || 'Premium digital gaming store based in Egypt. Verified accounts, gift cards, subscriptions, and gaming gear with instant delivery and 1-Year full warranty.');

  const facebookUrl = storeSettings?.facebook || 'https://facebook.com/zerolag.games';
  const instagramHandle = storeSettings?.instagram || '@zerolag_games';
  const addressVal = storeSettings?.address || '6th of October City, Giza, Egypt';
  const phoneVal = storeSettings?.phone || '01114763125';

  const waRaw = storeSettings?.whatsApp || '01114763125';
  const waClean = waRaw.replace(/[^\d]/g, '');
  const whatsAppUrl = `https://wa.me/${waClean}`;

  return (
    <footer className="bg-[#070709] border-t border-white/10 pt-14 pb-8 text-gray-400">
      <div className="zl-container space-y-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-10">

          {/* Brand Info */}
          <div className="space-y-4">
            <Link to="/" className="inline-block">
              <Logo storeSettings={storeSettings} size={32} />
            </Link>
            <p className="text-xs leading-relaxed font-medium text-gray-400">
              {storeDesc}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <a
                href={facebookUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="Facebook"
                className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center hover:bg-[#1877F2] hover:text-white hover:border-transparent transition-all"
              >
                <Facebook size={16} />
              </a>
              <a
                href={`https://instagram.com/${instagramHandle.replace('@', '')}`}
                target="_blank"
                rel="noreferrer"
                aria-label="Instagram"
                className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center hover:bg-[#E4405F] hover:text-white hover:border-transparent transition-all"
              >
                <Instagram size={16} />
              </a>
              <a
                href={whatsAppUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="WhatsApp"
                className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center hover:bg-[#25D366] hover:text-white hover:border-transparent transition-all"
              >
                <MessageSquare size={16} />
              </a>
              <PWAInstallButton variant="footer" />
            </div>
          </div>

          {/* Quick Links */}
          <div className="space-y-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-white">
              {language === 'ar' ? 'روابط سريعة' : 'Quick Links'}
            </h4>
            <ul className="space-y-2.5 text-xs font-medium">
              <li>
                <Link to="/" className="hover:text-[#00F0FF] transition-colors inline-block py-0.5">
                  {t('nav.home', 'Home')}
                </Link>
              </li>
              <li>
                <Link to="/shop" className="hover:text-[#00F0FF] transition-colors inline-block py-0.5">
                  {t('nav.shop', 'Shop All')}
                </Link>
              </li>
              <li>
                <Link to="/shop?discounted=true" className="hover:text-pink-400 transition-colors inline-block py-0.5">
                  {t('nav.offers', 'Special Offers')}
                </Link>
              </li>
              <li>
                <Link to="/lookup" className="hover:text-[#00F0FF] transition-colors inline-block py-0.5">
                  {t('nav.track_orders', 'Track Orders')}
                </Link>
              </li>
              <li>
                <Link to="/about" className="hover:text-[#00F0FF] transition-colors inline-block py-0.5">
                  {t('nav.about', 'About')}
                </Link>
              </li>
              <li>
                <Link to="/contact" className="hover:text-[#00F0FF] transition-colors inline-block py-0.5">
                  {t('nav.contact', 'Contact')}
                </Link>
              </li>
            </ul>
          </div>

          {/* Store Categories */}
          <div className="space-y-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-white">
              {language === 'ar' ? 'أقسام المتجر' : 'Categories'}
            </h4>
            <ul className="space-y-2.5 text-xs font-medium">
              <li>
                <Link to="/shop?category=Games" className="hover:text-[#00F0FF] transition-colors inline-block py-0.5">
                  {t('nav.games', 'Games')}
                </Link>
              </li>
              <li>
                <Link to="/shop?category=Gift%20Cards" className="hover:text-[#00F0FF] transition-colors inline-block py-0.5">
                  {t('nav.gift_cards', 'Gift Cards')}
                </Link>
              </li>
              <li>
                <Link to="/shop?category=Subscriptions" className="hover:text-[#00F0FF] transition-colors inline-block py-0.5">
                  {t('nav.subscriptions', 'Subscriptions')}
                </Link>
              </li>
              <li>
                <Link to="/shop?category=Top%20Up" className="hover:text-[#00F0FF] transition-colors inline-block py-0.5">
                  {t('nav.top_up', 'Top Up')}
                </Link>
              </li>
              <li>
                <Link to="/shop?category=Hardware" className="hover:text-[#00F0FF] transition-colors inline-block py-0.5">
                  {t('nav.hardware', 'Hardware & Accessories')}
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact Coordinates */}
          <div className="space-y-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-white">
              {language === 'ar' ? 'تواصل معنا' : 'Contact & Support'}
            </h4>
            <ul className="space-y-3 text-xs font-medium">
              <li className="flex items-start gap-2.5">
                <MapPin size={16} className="text-[#00F0FF] shrink-0 mt-0.5" />
                <span>{addressVal}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone size={16} className="text-[#00F0FF] shrink-0" />
                <a href={`tel:${phoneVal}`} dir="ltr" className="hover:text-white transition-colors font-mono tabular-nums">
                  {phoneVal}
                </a>
              </li>
              <li className="flex items-center gap-2.5 min-w-0">
                <Mail size={16} className="text-[#00F0FF] shrink-0" />
                <a href="mailto:zerolag0000@gmail.com" dir="ltr" className="hover:text-white transition-colors font-mono truncate">
                  zerolag0000@gmail.com
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Copyright & Payment Methods */}
        <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px]">
          <p className="text-gray-500 text-center sm:text-start">
            © {new Date().getFullYear()} ZeroLag Games Store. {t('common.all_rights_reserved', 'All Rights Reserved')}.
          </p>

          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2 text-[10px] font-bold text-gray-400">
            <span className="px-2.5 py-1 bg-white/5 rounded-md border border-white/10">INSTAPAY</span>
            <span className="px-2.5 py-1 bg-white/5 rounded-md border border-white/10">VODAFONE CASH</span>
            <span className="px-2.5 py-1 bg-white/5 rounded-md border border-white/10">VISA / MASTERCARD</span>
            <span className="px-2.5 py-1 bg-white/5 rounded-md border border-white/10">COD</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
