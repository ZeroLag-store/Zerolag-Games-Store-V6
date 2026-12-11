import React from 'react';
import ZeroLagLogo from './ZeroLagLogo';
import { normalizeImageUrl } from '../lib/imageUtils';

interface LogoProps {
  className?: string;
  invertColor?: boolean;
  size?: number;
  variant?: 'full' | 'icon' | 'horizontal' | 'stacked';
  showSubtitle?: boolean;
  compactMobile?: boolean;
  storeSettings?: any;
}

export default function Logo({
  className = '',
  invertColor = false,
  size = 38,
  variant = 'horizontal',
  showSubtitle = true,
  compactMobile = false,
  storeSettings,
}: LogoProps) {
  // If a custom logo URL is uploaded and not broken, allow displaying it, otherwise default to pristine SVG
  const logoUrl = normalizeImageUrl(storeSettings?.logoUrl);
  const [imgFailed, setImgFailed] = React.useState(false);

  React.useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  if (logoUrl && !imgFailed) {
    return (
      <div className={`inline-flex items-center gap-2 sm:gap-2.5 min-w-0 max-w-full ${className}`}>
        <img
          src={logoUrl}
          alt="ZeroLag Games Store"
          className={`${compactMobile ? 'h-7 min-[375px]:h-8 sm:h-10' : 'h-9 sm:h-10'} w-auto object-contain shrink-0`}
          draggable={false}
          referrerPolicy="no-referrer"
          onError={(e) => {
            e.currentTarget.onerror = null;
            setImgFailed(true);
          }}
        />
        <div className="flex flex-col leading-none justify-center min-w-0">
          <span
            className={`${
              compactMobile ? 'text-xs min-[375px]:text-sm sm:text-base' : 'text-sm sm:text-base'
            } font-black tracking-tight uppercase truncate ${
              invertColor ? 'text-gray-900' : 'text-white'
            }`}
          >
            {storeSettings?.storeName || 'ZeroLag'}
          </span>
          {showSubtitle && (
            <span
              className={`${
                compactMobile ? 'hidden min-[375px]:block' : ''
              } text-[8px] font-bold tracking-[0.25em] uppercase mt-0.5 truncate ${
                invertColor ? 'text-gray-500' : 'text-gray-400'
              }`}
            >
              GAME STORE
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <ZeroLagLogo
      size={size}
      variant={variant}
      className={className}
      invertColor={invertColor}
      showSubtitle={showSubtitle}
      compactMobile={compactMobile}
    />
  );
}
