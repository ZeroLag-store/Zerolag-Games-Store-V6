export type StorageFolder = 'products' | 'categories' | 'banners' | 'brands' | 'misc';

export type ImageStorageStatus = 'r2' | 'cloudinary' | 'missing';

export const R2_PUBLIC_URL = 'https://images.zerolaggames.com';

/**
 * Normalizes a stored image URL safely (trims whitespace/newlines, upgrades protocol-relative
 * or http:// R2 URLs to https://). Never invents or replaces missing/external URLs.
 */
export function normalizeImageUrl(url?: string | null): string {
  if (!url || typeof url !== 'string') return '';
  let cleaned = url.replace(/[\r\n\t]+/g, '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('//')) {
    cleaned = `https:${cleaned}`;
  }
  if (/^http:\/\/images\.zerolaggames\.com/i.test(cleaned)) {
    cleaned = cleaned.replace(/^http:\/\//i, 'https://');
  }
  return cleaned;
}

export function isR2ImageUrl(url?: string | null): boolean {
  const trimmed = normalizeImageUrl(url).toLowerCase();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.hostname === 'images.zerolaggames.com' || parsed.hostname.endsWith('.r2.dev');
  } catch {
    return trimmed.includes('images.zerolaggames.com');
  }
}

export function isCloudinaryUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim().toLowerCase();
  return trimmed.includes('res.cloudinary.com') || trimmed.includes('cloudinary.com/');
}

export function getImageStatus(url?: string | null, isBroken?: boolean): ImageStorageStatus {
  if (isBroken) return 'missing';
  if (!url || typeof url !== 'string' || url.trim() === '') return 'missing';
  if (isCloudinaryUrl(url)) return 'cloudinary';
  if (isR2ImageUrl(url)) return 'r2';
  // Any non-empty custom external URL (e.g. unsplash or migrated asset) that isn't Cloudinary
  // still needs migration attention if not yet on R2, or treat non-R2/non-Cloudinary carefully:
  // For status indicator: Green = Cloudflare R2, Orange = Old Cloudinary (or external legacy), Red = Missing/broken.
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('/')) {
    return 'cloudinary';
  }
  return 'missing';
}

export function getStrictImageOriginStatus(url?: string | null, isBroken?: boolean): {
  status: ImageStorageStatus;
  label: string;
  origin: 'r2' | 'cloudinary' | 'external' | 'missing';
} {
  if (isBroken || !url || typeof url !== 'string' || url.trim() === '') {
    return { status: 'missing', label: isBroken ? 'Broken' : 'Missing', origin: 'missing' };
  }
  if (isR2ImageUrl(url)) {
    return { status: 'r2', label: 'Cloudflare R2', origin: 'r2' };
  }
  if (isCloudinaryUrl(url)) {
    return { status: 'cloudinary', label: 'Old Cloudinary', origin: 'cloudinary' };
  }
  return { status: 'cloudinary', label: 'External URL', origin: 'external' };
}
