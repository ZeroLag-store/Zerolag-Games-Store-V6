import React, { useEffect, useRef, useState } from 'react';
import { normalizeImageUrl } from '../lib/imageUtils';

export type ProductImageStatus = 'loading' | 'loaded' | 'error' | 'empty';
export type ProductImageRole = 'cover' | 'banner' | 'screenshot' | 'logo';

interface ProductImageProps {
  src?: string | null;
  alt: string;
  /** Semantic media role to enforce tailored cropping protection without breaking existing callers. */
  role?: ProductImageRole;
  /** How the image fits its container: 'cover' for portrait game covers/banners, 'contain' for PDP/Admin/hardware. */
  fit?: 'cover' | 'contain';
  /** Tailwind aspect/dimension classes applied to the outer dark container (e.g. "aspect-[2/3]", "aspect-[4/3]", "w-14 h-16"). */
  aspectRatio?: string;
  /** Additional classes for the outer frame container. */
  className?: string;
  /** Optional inner padding around artwork (mainly for 'contain' mode). */
  paddingClassName?: string;
  /** Additional classes for the <img> element itself. */
  imgClassName?: string;
  /** Custom container background classes (defaults to ZeroLag dark studio backdrop). */
  bgClassName?: string;
  /** Compact mode for small thumbnails (simplifies placeholder graphic). */
  compact?: boolean;
  /** Optional label for ARIA description only (never rendered inside the image box). */
  fallbackLabel?: string;
  /** Mark hero/above-the-fold product showcase images as eager high-priority. */
  priority?: boolean;
  /** Subtle scale-on-group-hover animation. */
  hoverZoom?: boolean;
  /** Transparent backdrop mode. */
  transparentBackdrop?: boolean;
  /** Notify parent components (e.g. Admin Inventory/ProductForm R2 status telemetry). */
  onStatusChange?: (status: 'loaded' | 'error' | 'empty') => void;
  /** Optional referrer policy. */
  referrerPolicy?: React.HTMLAttributeReferrerPolicy;
}

/**
 * Subtle full-frame gaming placeholder for missing or failed product artwork.
 * Never displays product title text inside the image frame and fills the exact container bounds.
 */
function GamingArtworkPlaceholder({
  alt,
  compact,
  transparentBackdrop,
}: {
  alt: string;
  compact: boolean;
  transparentBackdrop: boolean;
}) {
  return (
    <div
      role="img"
      aria-label={alt || 'Product artwork'}
      className={`relative z-10 w-full h-full flex items-center justify-center overflow-hidden ${
        transparentBackdrop
          ? 'bg-[#0D0F14]/85 border border-white/10 rounded-2xl'
          : 'bg-gradient-to-b from-[#151821] via-[#101218] to-[#0B0C10]'
      }`}
    >
      {/* Subtle architectural grid */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-[0.14] bg-[linear-gradient(to_right,rgba(255,255,255,0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.06)_1px,transparent_1px)] bg-[size:22px_22px]"
      />

      {/* Soft cyan & slate radial ambient glow */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(0,240,255,0.13)_0%,rgba(108,92,231,0.06)_38%,transparent_72%)]"
      />

      {!compact && (
        <>
          <span aria-hidden="true" className="absolute top-3 start-3 w-3 h-3 border-t border-s border-[#00F0FF]/30 rounded-ts-sm" />
          <span aria-hidden="true" className="absolute top-3 end-3 w-3 h-3 border-t border-e border-[#00F0FF]/30 rounded-te-sm" />
          <span aria-hidden="true" className="absolute bottom-3 start-3 w-3 h-3 border-b border-s border-[#00F0FF]/30 rounded-bs-sm" />
          <span aria-hidden="true" className="absolute bottom-3 end-3 w-3 h-3 border-b border-e border-[#00F0FF]/30 rounded-be-sm" />
        </>
      )}

      {/* Integrated ZeroLag Gaming Crest Emblem */}
      <div className="relative z-10 flex flex-col items-center justify-center w-full h-full p-3">
        <svg
          viewBox="0 0 120 120"
          fill="none"
          aria-hidden="true"
          className={compact ? 'w-3/5 h-3/5 max-w-[28px]' : 'w-[44%] max-w-[96px] h-auto'}
        >
          <path
            d="M60 10L103 35V85L60 110L17 85V35L60 10Z"
            stroke="url(#zlPlaceholderGrad)"
            strokeWidth="2.5"
            fill="rgba(0, 240, 255, 0.04)"
          />
          <path
            d="M60 22L92 40.5V79.5L60 98L28 79.5V40.5L60 22Z"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1.5"
          />
          <path
            d="M41 54C36.5 54 33 58 32 64.5L30.5 73.5C30 76.5 32.5 78.5 35 77.5L42.5 72.5C44.5 71 47 70.5 49.5 70.5H70.5C73 70.5 75.5 71 77.5 72.5L85 77.5C87.5 78.5 90 76.5 89.5 73.5L88 64.5C87 58 83.5 54 79 54H41Z"
            stroke="rgba(255,255,255,0.34)"
            strokeWidth="2.4"
            strokeLinejoin="round"
            fill="rgba(255,255,255,0.03)"
          />
          <path
            d="M44 59.5V66.5M40.5 63H47.5"
            stroke="#00F0FF"
            strokeOpacity="0.65"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="76" cy="60.5" r="1.7" fill="#00F0FF" fillOpacity="0.7" />
          <circle cx="80" cy="64" r="1.7" fill="rgba(255,255,255,0.45)" />
          <circle cx="72" cy="64" r="1.7" fill="rgba(255,255,255,0.45)" />
          <circle cx="76" cy="67.5" r="1.7" fill="rgba(255,255,255,0.45)" />
          <defs>
            <linearGradient id="zlPlaceholderGrad" x1="17" y1="10" x2="103" y2="110" gradientUnits="userSpaceOnUse">
              <stop stopColor="#00F0FF" stopOpacity="0.45" />
              <stop offset="0.5" stopColor="#6C5CE7" stopOpacity="0.25" />
              <stop offset="1" stopColor="#00F0FF" stopOpacity="0.45" />
            </linearGradient>
          </defs>
        </svg>
      </div>
    </div>
  );
}

/**
 * Unified ZeroLag Product Image Presenter
 * - Distinguishes 'cover', 'banner', 'screenshot', and 'logo' roles.
 * - Rejects 1x1 / 2x2 tracking or error pixels and renders clean placeholder fallback.
 * - Protects square & landscape artwork from harsh side-cropping inside portrait 2:3 cards.
 */
export function ProductImage({
  src,
  alt,
  role,
  fit = 'contain',
  aspectRatio = 'aspect-[4/3]',
  className = '',
  paddingClassName = '',
  imgClassName = '',
  bgClassName = 'bg-[#0A0B0E]',
  compact = false,
  fallbackLabel,
  priority = false,
  hoverZoom = false,
  transparentBackdrop = false,
  onStatusChange,
  referrerPolicy = 'no-referrer',
}: ProductImageProps) {
  const trimmedSrc = normalizeImageUrl(src);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;

  const [status, setStatus] = useState<ProductImageStatus>(() => (trimmedSrc ? 'loading' : 'empty'));
  const [isNonPortraitArtwork, setIsNonPortraitArtwork] = useState(false);

  useEffect(() => {
    setIsNonPortraitArtwork(false);
    if (!trimmedSrc) {
      setStatus('empty');
      onStatusChangeRef.current?.('empty');
      return;
    }

    const el = imgRef.current;
    if (el && el.complete) {
      if (el.naturalWidth > 2 && el.naturalHeight > 2) {
        if (el.naturalWidth / el.naturalHeight > 1.05) {
          setIsNonPortraitArtwork(true);
        }
        setStatus('loaded');
        onStatusChangeRef.current?.('loaded');
        return;
      }
      if (el.naturalWidth > 0 && el.naturalWidth <= 2) {
        setStatus('error');
        onStatusChangeRef.current?.('error');
        return;
      }
    }

    setStatus('loading');
  }, [trimmedSrc]);

  const showPlaceholder = status === 'empty' || status === 'error';
  const isLoading = status === 'loading';
  const containerSurface = transparentBackdrop ? 'bg-transparent' : bgClassName;

  // Determine effective image fit respecting media role and aspect protection
  const effectiveRole: ProductImageRole =
    role || (fit === 'cover' ? 'cover' : 'logo');

  const isPortraitFrame = aspectRatio.includes('2/3') || aspectRatio.includes('3/4') || aspectRatio.includes('full h-full');
  const needsLandscapeContainProtection =
    !compact &&
    effectiveRole === 'cover' &&
    fit === 'cover' &&
    isPortraitFrame &&
    isNonPortraitArtwork;

  const resolvedFit =
    effectiveRole === 'banner'
      ? 'cover'
      : effectiveRole === 'screenshot' || effectiveRole === 'logo'
      ? 'contain'
      : needsLandscapeContainProtection
      ? 'contain'
      : fit;

  const fitClass = resolvedFit === 'cover' ? 'object-cover object-center' : 'object-contain object-center';

  return (
    <div
      className={`relative overflow-hidden flex items-center justify-center select-none ${aspectRatio} ${containerSurface} ${className}`}
    >
      {/* Loading skeleton shimmer while image downloads */}
      {isLoading && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-white/[0.04] via-white/[0.08] to-white/[0.03] animate-pulse"
        />
      )}

      {/* Ambient blurred fill layer when square/wide artwork sits in a portrait cover card */}
      {status === 'loaded' && needsLandscapeContainProtection && (
        <img
          src={trimmedSrc}
          alt=""
          aria-hidden="true"
          draggable={false}
          referrerPolicy={referrerPolicy}
          onError={() => setStatus('error')}
          className="absolute inset-0 w-full h-full object-cover object-center scale-110 blur-xl opacity-35 pointer-events-none"
        />
      )}

      {/* Missing / Broken Image Clean Gaming Placeholder */}
      {showPlaceholder ? (
        <GamingArtworkPlaceholder
          alt={alt || fallbackLabel || 'Product artwork'}
          compact={compact}
          transparentBackdrop={transparentBackdrop}
        />
      ) : (
        <img
          key={trimmedSrc}
          ref={imgRef}
          src={trimmedSrc}
          alt={alt || ''}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={priority ? 'high' : undefined}
          referrerPolicy={referrerPolicy}
          draggable={false}
          onLoad={(e) => {
            const imgEl = e.currentTarget;
            if (imgEl.naturalWidth <= 2 || imgEl.naturalHeight <= 2) {
              setStatus('error');
              onStatusChangeRef.current?.('error');
              return;
            }
            if (imgEl.naturalWidth / imgEl.naturalHeight > 1.05) {
              setIsNonPortraitArtwork(true);
            }
            setStatus('loaded');
            onStatusChangeRef.current?.('loaded');
          }}
          onError={() => {
            setStatus('error');
            onStatusChangeRef.current?.('error');
          }}
          className={`relative z-10 w-full h-full ${fitClass} ${
            needsLandscapeContainProtection ? 'p-2' : paddingClassName
          } ${
            hoverZoom
              ? 'transition-all duration-500 ease-out group-hover:scale-[1.04]'
              : 'transition-opacity duration-200'
          } ${isLoading ? 'opacity-0' : 'opacity-100'} ${imgClassName}`}
        />
      )}
    </div>
  );
}

export default ProductImage;
