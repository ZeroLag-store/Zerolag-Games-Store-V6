import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useLanguage } from '../contexts/LanguageContext';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { isRTL } = useLanguage();

  if (isOnline) return null;

  return (
    <div
      className="fixed bottom-4 start-4 end-4 sm:end-auto sm:max-w-md z-50 flex items-center gap-3 rounded-xl bg-[#0B0B0F]/95 border border-amber-500/50 px-4 py-2.5 text-xs font-semibold text-amber-200 shadow-[0_0_20px_rgba(245,158,11,0.25)] backdrop-blur-md"
      dir={isRTL ? 'rtl' : 'ltr'}
      role="alert"
    >
      <div className="flex items-center justify-center shrink-0">
        <WifiOff className="w-4 h-4 text-amber-400" />
      </div>
      <div className="flex-1">
        <div className="font-bold text-amber-300">
          {isRTL ? 'وضع عدم الاتصال' : 'Offline Mode'}
        </div>
        <div className="text-[11px] text-gray-300">
          {isRTL
            ? 'أنت تعمل بوضع عدم الاتصال. يتم عرض الملفات المخزنة.'
            : 'You are currently offline. Cached resources are being used.'}
        </div>
      </div>
    </div>
  );
};

export default OfflineIndicator;
