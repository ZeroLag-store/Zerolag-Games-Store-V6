import { auth } from "../firebase";
import { isR2ImageUrl, type StorageFolder } from "./imageUtils";

export type UploadProgressCallback = (percent: number) => void;

export interface UploadResult {
  url: string;
  publicId: string;
  key: string;
  folder: StorageFolder;
  size?: number;
  originalSize?: number;
  width?: number;
  height?: number;
}

export interface StorageStatusResponse {
  success: boolean;
  provider: string;
  configured: boolean;
  missingEnvVars: string[];
  hasAccountId: boolean;
  hasAccessKeyId: boolean;
  hasSecretAccessKey: boolean;
  bucketName: string;
  publicUrl: string;
  endpoint: string;
  webpOptimization: boolean;
  maxUploadSizeBytes: number;
  allowedFormats: string[];
}

const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

function validateClientImageFile(file: File, maxSizeMb: number) {
  if (!file) {
    throw new Error("No image file selected.");
  }
  const mime = (file.type || "").toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(mime)) {
    throw new Error("Unsupported file type. Please select a JPG, JPEG, PNG, or WebP image.");
  }
  const maxBytes = maxSizeMb * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(`Image exceeds ${maxSizeMb}MB limit. Please choose a smaller image.`);
  }
}

async function getAuthBearerToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("Authentication required. Please sign in to upload images.");
  }
  return await user.getIdToken();
}

function sendMultipartUpload(params: {
  endpoint: string;
  file: File;
  token: string;
  folder?: StorageFolder;
  onProgress?: UploadProgressCallback;
}): Promise<UploadResult> {
  const { endpoint, file, token, folder, onProgress } = params;

  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file);
    if (folder) {
      formData.append("folder", folder);
    }

    const xhr = new XMLHttpRequest();
    xhr.open("POST", endpoint, true);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const percentComplete = Math.round((event.loaded / event.total) * 100);
        onProgress(Math.min(99, percentComplete));
      }
    };

    xhr.onload = () => {
      let data: any = {};
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : {};
      } catch {
        data = {};
      }

      if (xhr.status >= 200 && xhr.status < 300 && data?.url) {
        if (onProgress) onProgress(100);
        resolve({
          url: data.url,
          publicId: data.publicId || data.key || "",
          key: data.key || data.publicId || "",
          folder: (data.folder || folder || "products") as StorageFolder,
          size: data.size,
          originalSize: data.originalSize,
          width: data.width,
          height: data.height,
        });
      } else {
        const msg =
          data?.error ||
          data?.message ||
          `Upload failed with HTTP ${xhr.status}`;
        reject(new Error(msg));
      }
    };

    xhr.onerror = () => {
      reject(new Error("Network error occurred during Cloudflare R2 image upload."));
    };

    xhr.send(formData);
  });
}

/**
 * Admin upload helper: sends image to backend /api/admin/storage/upload,
 * optimizes to WebP with sharp, and stores in Cloudflare R2.
 */
export async function uploadMedia(
  file: File,
  onProgress?: UploadProgressCallback,
  options?: { folder?: StorageFolder }
): Promise<UploadResult> {
  validateClientImageFile(file, 10);
  const token = await getAuthBearerToken();
  return sendMultipartUpload({
    endpoint: "/api/admin/storage/upload",
    file,
    token,
    folder: options?.folder || "products",
    onProgress,
  });
}

/**
 * Authenticated customer upload helper for checkout payment receipts.
 * Routes to /api/storage/upload-receipt (verifyUserToken) -> R2 misc/ folder.
 */
export async function uploadPaymentReceipt(
  file: File,
  onProgress?: UploadProgressCallback
): Promise<UploadResult> {
  validateClientImageFile(file, 8);
  const token = await getAuthBearerToken();
  return sendMultipartUpload({
    endpoint: "/api/storage/upload-receipt",
    file,
    token,
    onProgress,
  });
}

/**
 * Safely deletes an unused R2 image via backend reference check.
 * Never calls Cloudinary APIs; skips non-R2 URLs cleanly.
 */
export async function deleteImageHelper(url: string): Promise<void> {
  if (!url || !isR2ImageUrl(url)) {
    return;
  }
  try {
    const token = await getAuthBearerToken();
    const res = await fetch("/api/admin/storage/delete", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ url }),
    });
    if (!res.ok) {
      const payload = await res.json().catch(() => ({}));
      console.warn("R2 storage delete skipped/failed:", payload?.error || res.status);
    }
  } catch (err) {
    console.warn("R2 delete helper warning:", err);
  }
}

export async function getStorageStatus(): Promise<StorageStatusResponse> {
  const token = await getAuthBearerToken();
  const res = await fetch("/api/admin/storage/status", {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Failed to load storage status (${res.status})`);
  }
  return data as StorageStatusResponse;
}

export async function fetchImageBackupSnapshot(): Promise<any> {
  const token = await getAuthBearerToken();
  const res = await fetch("/api/admin/storage/backup", {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Failed to export image backup (${res.status})`);
  }
  return data;
}
