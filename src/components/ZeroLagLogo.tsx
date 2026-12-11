import React from 'react';

interface ZeroLagLogoProps {
  size?: number;
  variant?: 'full' | 'icon' | 'horizontal' | 'stacked';
  className?: string;
  invertColor?: boolean;
  showSubtitle?: boolean;
  compactMobile?: boolean;
}

/**
 * Pixel-perfect scalable vector implementation of the official ZeroLag Games Store brand logo.
 * Rebuilt from the official brand asset:
 * - Scalable controller glyph with top bumper, left D-pad, dual center slots, and circular action ring.
 * - Precision stencil-cut "ØLAG" wordmark with horizontal glitch slices and slashed Ø.
 * - Subtitle "GAME STORE" with crisp letter-spacing.
 */
export default function ZeroLagLogo({
  size = 40,
  variant = 'horizontal',
  className = '',
  invertColor = false,
  showSubtitle = true,
  compactMobile = false,
}: ZeroLagLogoProps) {
  const primaryColor = invertColor ? '#0B0B0F' : '#FFFFFF';
  const secondaryColor = invertColor ? '#4B5563' : '#94A3B8';

  // Controller Mark SVG Icon
  const ControllerIcon = ({
    iconSize,
    responsiveClass = '',
  }: {
    iconSize: number;
    responsiveClass?: string;
  }) => (
    <svg
      width={responsiveClass ? undefined : iconSize}
      height={responsiveClass ? undefined : iconSize * 0.65}
      viewBox="0 0 100 65"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 transition-transform duration-200 group-hover:scale-105 ${responsiveClass}`}
      aria-hidden="true"
    >
      <defs>
        <mask id={`zlControllerMask-${invertColor ? 'inv' : 'std'}`}>
          {/* White fills visible body */}
          <rect x="0" y="0" width="100" height="65" fill="#FFFFFF" />

          {/* Black cuts out inner controller holes */}
          {/* Left: D-Pad cross */}
          <rect x="17" y="27" width="15" height="4.5" rx="1" fill="#000000" />
          <rect x="22.25" y="21.75" width="4.5" height="15" rx="1" fill="#000000" />

          {/* Center: Dual vertical button slots */}
          <rect x="42.5" y="24" width="3.5" height="7" rx="1.5" fill="#000000" />
          <rect x="49" y="24" width="3.5" height="7" rx="1.5" fill="#000000" />

          {/* Right: Characteristic ZeroLag round button with center cutout ring */}
          <circle cx="73" cy="29" r="8.5" fill="#000000" />
          <circle cx="73" cy="29" r="4" fill="#FFFFFF" />
        </mask>
      </defs>

      {/* Top bumper/cartridge connector */}
      <rect x="37" y="2" width="26" height="5.5" rx="2.75" fill={primaryColor} />

      {/* Main Controller Body with cutout mask */}
      <path
        d="M 23,10
           C 31,9.5 41,9 50,9
           C 59,9 69,9.5 77,10
           C 87,10.5 96.5,18 96.5,31
           C 96.5,44 83,55.5 74,55.5
           C 68,55.5 61,43.5 50,43.5
           C 39,43.5 32,55.5 26,55.5
           C 17,55.5 3.5,44 3.5,31
           C 3.5,18 13,10.5 23,10 Z"
        fill={primaryColor}
        mask={`url(#zlControllerMask-${invertColor ? 'inv' : 'std'})`}
      />
    </svg>
  );

  // Stencil Glitched "ØLAG" Vector Wordmark
  const OlagWordmark = ({
    width = 120,
    height = 32,
    responsiveClass = '',
  }: {
    width?: number;
    height?: number;
    responsiveClass?: string;
  }) => (
    <svg
      width={responsiveClass ? undefined : width}
      height={responsiveClass ? undefined : height}
      viewBox="0 0 160 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${responsiveClass}`}
      aria-hidden="true"
    >
      <defs>
        {/* Horizontal glitch slice mask */}
        <mask id={`zlGlitchMask-${invertColor ? 'inv' : 'std'}`}>
          <rect x="0" y="0" width="160" height="40" fill="#FFFFFF" />
          {/* Glitch slices cutting horizontally through letters */}
          <rect x="2" y="13" width="156" height="1.8" fill="#000000" />
          <rect x="0" y="24" width="160" height="1.5" fill="#000000" />
          {/* Subtle vertical tick cuts */}
          <rect x="18" y="11" width="3" height="3" fill="#000000" />
          <rect x="58" y="23" width="4" height="3" fill="#000000" />
          <rect x="100" y="12" width="3.5" height="3" fill="#000000" />
          <rect x="135" y="22" width="4" height="3" fill="#000000" />
        </mask>
      </defs>

      {/* Main letter shapes with glitch mask */}
      <g fill={primaryColor} mask={`url(#zlGlitchMask-${invertColor ? 'inv' : 'std'})`}>
        {/* Letter 'Ø': Bold geometric ring with diagonal slash */}
        <path
          d="M 6,5 H 32 V 35 H 6 Z M 14,13 H 24 V 27 H 14 Z"
          fillRule="evenodd"
        />
        {/* Diagonal slash cutting Ø */}
        <polygon points="32,3 36,3 6,37 2,37" />

        {/* Letter 'L' */}
        <path d="M 44,5 H 52 V 27 H 70 V 35 H 44 Z" />

        {/* Letter 'A' with stencil cuts */}
        <path
          d="M 88,5 H 96 L 110,35 H 100 L 97,27 H 86 L 83,35 H 74 Z M 92,13 L 88,21 H 95 Z"
          fillRule="evenodd"
        />

        {/* Letter 'G' with geometric block construction */}
        <path
          d="M 120,5 H 148 V 13 H 128 V 27 H 140 V 19 H 133 V 13 H 148 V 35 H 120 Z"
        />
      </g>
    </svg>
  );

  // Variant: Icon only
  if (variant === 'icon') {
    return (
      <div
        className={`inline-flex items-center justify-center select-none ${className}`}
        role="img"
        aria-label="ZeroLag Games Store"
      >
        <ControllerIcon iconSize={size} />
      </div>
    );
  }

  // Variant: Stacked (like the official square poster)
  if (variant === 'stacked') {
    return (
      <div
        className={`inline-flex flex-col items-center justify-center text-center gap-2 select-none ${className}`}
        role="img"
        aria-label="ZeroLag Games Store"
      >
        <ControllerIcon iconSize={size * 1.4} />
        <OlagWordmark width={size * 2} height={size * 0.5} />
        {showSubtitle && (
          <span
            className="text-[9px] font-black uppercase tracking-[0.3em] select-none -mt-0.5"
            style={{ color: secondaryColor }}
          >
            GAME STORE
          </span>
        )}
      </div>
    );
  }

  // Variant: Horizontal (Standard for Header / Navbar / Footer)
  return (
    <div
      className={`inline-flex items-center ${
        compactMobile ? 'gap-1.5 min-[375px]:gap-2.5 sm:gap-3.5 max-w-full min-w-0' : 'gap-2.5 sm:gap-3.5'
      } select-none ${className}`}
      role="img"
      aria-label="ZeroLag Games Store"
    >
      <ControllerIcon
        iconSize={size}
        responsiveClass={compactMobile ? 'w-[28px] h-auto min-[375px]:w-[34px] sm:w-[38px]' : ''}
      />

      <div className="flex flex-col justify-center leading-none min-w-0">
        <div className="flex items-center">
          <OlagWordmark
            width={Math.round(size * 2.4)}
            height={Math.round(size * 0.6)}
            responsiveClass={compactMobile ? 'w-[66px] h-auto min-[375px]:w-[82px] sm:w-[92px]' : ''}
          />
        </div>
        {showSubtitle && (
          <span
            className={`${
              compactMobile ? 'hidden min-[375px]:block text-[7.5px] sm:text-[9.5px]' : 'text-[8px] sm:text-[9.5px]'
            } font-black uppercase tracking-[0.26em] select-none mt-0.5 transition-colors whitespace-nowrap`}
            style={{ color: secondaryColor }}
          >
            GAME STORE
          </span>
        )}
      </div>
    </div>
  );
}
