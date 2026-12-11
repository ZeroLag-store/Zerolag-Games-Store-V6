import React, { useState } from 'react';
import { Download, Smartphone, X, Check } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useLanguage } from '../contexts/LanguageContext';

interface PWAInstallButtonProps {
  variant?: 'navbar' | 'mobile' | 'footer' | 'banner';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'navbar',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);
  const { language, isRTL, t } = useLanguage();

  // If already running in standalone mode as installed PWA, hide completely
  if (isInstalled && !justInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome) {
        setJustInstalled(true);
        setTimeout(() => setJustInstalled(false), 4000);
      }
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  // If not installable and not iOS (e.g. unsupported desktop browser where prompt isn't fired), hide
  if (!isInstallable && !isIOS && !justInstalled) {
    return null;
  }

  const buttonText = justInstalled
    ? (isRTL ? 'تم التثبيت بنجاح!' : 'Installed!')
    : (isIOS
      ? (isRTL ? 'تثبيت على الآيفون' : 'Install on iOS')
      : (isRTL ? 'تثبيت التطبيق' : 'Install App'));

  return (
    <>
      {variant === 'navbar' && (
        <button
          onClick={handleInstallClick}
          aria-label={buttonText}
          className={`relative group flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all duration-300 ${
            justInstalled
              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
              : 'bg-[#00F0FF]/10 hover:bg-[#00F0FF]/20 text-[#00F0FF] border border-[#00F0FF]/30 hover:border-[#00F0FF] shadow-[0_0_12px_rgba(0,240,255,0.15)] hover:shadow-[0_0_18px_rgba(0,240,255,0.35)]'
          } ${className}`}
        >
          {justInstalled ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : isIOS ? (
            <Smartphone className="w-3.5 h-3.5 group-hover:scale-110 transition-transform" />
          ) : (
            <Download className="w-3.5 h-3.5 group-hover:scale-110 transition-transform" />
          )}
          <span className="hidden sm:inline">{buttonText}</span>
        </button>
      )}

      {variant === 'mobile' && (
        <button
          onClick={handleInstallClick}
          className={`w-full flex items-center justify-between px-4 py-3 rounded-xl font-black text-sm uppercase tracking-wider transition-all duration-200 ${
            justInstalled
              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
              : 'bg-gradient-to-r from-[#00F0FF]/15 to-[#0080FF]/15 hover:from-[#00F0FF]/25 hover:to-[#0080FF]/25 text-[#00F0FF] border border-[#00F0FF]/30 shadow-[0_0_15px_rgba(0,240,255,0.2)]'
          } ${className}`}
        >
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-[#00F0FF]/20 text-[#00F0FF]">
              {justInstalled ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Download className="w-4 h-4" />
              )}
            </div>
            <div className="text-left rtl:text-right">
              <div className="text-white text-xs">{buttonText}</div>
              <div className="text-[10px] text-gray-400 font-normal normal-case">
                {isRTL ? 'تجربة سريعة وتصفح كامل بدون متصفح' : 'Fast standalone gaming experience'}
              </div>
            </div>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded bg-[#00F0FF]/20 text-[#00F0FF] font-bold">
            PWA
          </span>
        </button>
      )}

      {variant === 'footer' && (
        <button
          onClick={handleInstallClick}
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold text-gray-300 hover:text-[#00F0FF] hover:bg-[#00F0FF]/10 border border-white/10 hover:border-[#00F0FF]/40 transition-colors ${className}`}
        >
          <Download className="w-3.5 h-3.5 text-[#00F0FF]" />
          <span>{buttonText}</span>
        </button>
      )}

      {/* iOS Safari Guided Install Sheet */}
      {showIOSGuide && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-fadeIn"
          onClick={() => setShowIOSGuide(false)}
        >
          <div 
            className="w-full max-w-sm rounded-2xl bg-[#0F0F14] border border-[#00F0FF]/30 p-6 shadow-[0_0_30px_rgba(0,240,255,0.25)] text-white relative"
            onClick={(e) => e.stopPropagation()}
            dir={isRTL ? 'rtl' : 'ltr'}
          >
            <button
              onClick={() => setShowIOSGuide(false)}
              className="absolute top-4 right-4 rtl:right-auto rtl:left-4 text-gray-400 hover:text-white transition-colors p-1"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-[#00F0FF]/20 border border-[#00F0FF]/40 flex items-center justify-center text-[#00F0FF]">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-base uppercase tracking-wider text-white">
                  {isRTL ? 'تثبيت على iPhone / iPad' : 'Install on iPhone / iPad'}
                </h3>
                <p className="text-[11px] text-gray-400">ZeroLag Games Store</p>
              </div>
            </div>

            <div className="space-y-3 text-xs text-gray-300 bg-black/40 p-3.5 rounded-xl border border-white/5">
              <div className="flex items-start gap-2.5">
                <span className="flex items-center justify-center w-5 h-5 rounded-full bg-[#00F0FF]/20 text-[#00F0FF] text-[10px] font-black shrink-0 mt-0.5">
                  1
                </span>
                <span>
                  {isRTL ? (
                    <>اضغط على زر <strong>المشاركة (Share)</strong> أسفل متصفح Safari.</>
                  ) : (
                    <>Tap the <strong>Share</strong> button in the Safari toolbar below.</>
                  )}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="flex items-center justify-center w-5 h-5 rounded-full bg-[#00F0FF]/20 text-[#00F0FF] text-[10px] font-black shrink-0 mt-0.5">
                  2
                </span>
                <span>
                  {isRTL ? (
                    <>مرر لأسفل واختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.</>
                  ) : (
                    <>Scroll down and tap <strong>Add to Home Screen</strong>.</>
                  )}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="flex items-center justify-center w-5 h-5 rounded-full bg-[#00F0FF]/20 text-[#00F0FF] text-[10px] font-black shrink-0 mt-0.5">
                  3
                </span>
                <span>
                  {isRTL ? (
                    <>اضغط على <strong>إضافة (Add)</strong> في أعلى الزاوية اليمنى.</>
                  ) : (
                    <>Tap <strong>Add</strong> in the top-right corner to finish.</>
                  )}
                </span>
              </div>
            </div>

            <button
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full py-2.5 rounded-xl bg-[#00F0FF] hover:bg-[#00F0FF]/90 text-black font-black text-xs uppercase tracking-wider transition-colors shadow-[0_0_15px_rgba(0,240,255,0.4)]"
            >
              {isRTL ? 'حسناً، فهمت' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default PWAInstallButton;
