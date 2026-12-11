import React, { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";

interface SafeImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  fallbackLabel?: string;
  fallbackClassName?: string;
  compact?: boolean;
  onStatusChange?: (status: "loaded" | "error" | "empty") => void;
}

export function SafeImage({
  src,
  alt,
  className = "",
  fallbackLabel,
  fallbackClassName = "",
  compact = false,
  loading = "lazy",
  decoding = "async",
  onLoad,
  onError,
  onStatusChange,
  ...rest
}: SafeImageProps) {
  const trimmedSrc = typeof src === "string" ? src.trim() : "";
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
    if (!trimmedSrc) {
      onStatusChange?.("empty");
    }
  }, [trimmedSrc]);

  if (!trimmedSrc || hasError) {
    return (
      <div
        role="img"
        aria-label={alt || fallbackLabel || "Image unavailable"}
        className={`flex flex-col items-center justify-center bg-[#0D0F14] text-gray-500 border border-white/10 select-none overflow-hidden ${className} ${fallbackClassName}`}
      >
        <ImageOff
          size={compact ? 14 : 22}
          className="text-gray-600 shrink-0"
        />
        {!compact && fallbackLabel && (
          <span className="mt-1.5 px-2 text-center text-[10px] font-bold uppercase tracking-wider text-gray-500 leading-tight line-clamp-2">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={trimmedSrc}
      alt={alt || ""}
      loading={loading}
      decoding={decoding}
      className={className}
      onLoad={(e) => {
        onStatusChange?.("loaded");
        onLoad?.(e);
      }}
      onError={(e) => {
        setHasError(true);
        onStatusChange?.("error");
        onError?.(e);
      }}
      {...rest}
    />
  );
}
