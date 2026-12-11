import { auth } from "../firebase";
import { isR2ImageUrl, type StorageFolder } from "./imageUtils";
import { parseJsonResponseSafe, resolveApiUrl } from "./apiBase";

export type UploadProgressCallback = (percent: number) => void;

export type UploadStage =
  | "client-validation"
  | "auth-token"
  | "network-send"
  | "server-response"
  | "completed";

export interface UploadDiagnosticInfo {
  timestamp: string;
  endpoint: string;
  method: "POST";
  folder: StorageFolder;
  status: number;
  stage: UploadStage;
  reachedServer: boolean;
  safeError?: string;
}

export class StorageUploadError extends Error {
  status: number;
  endpoint: string;
  method: "POST";
  stage: UploadStage;
  reachedServer: boolean;

  constructor(params: {
    message: string;
    status: number;
    endpoint: string;
    stage: UploadStage;
    reachedServer: boolean;
  }) {
    super(params.message);
    this.name = "StorageUploadError";
    this.status = params.status;
    this.endpoint = params.endpoint;
    this.method = "POST";
    this.stage = params.stage;
    this.reachedServer = params.reachedServer;
  }
}

export interface UploadResult {
  url: string;
  publicId: string;
  key: string;
  folder: StorageFolder;
  size?: number;
  originalSize?: number;
  width?: number;
  height?: number;
  mimeType?: string;
}

export interface StorageStatusResponse {
  success: boolean;
  provider: string;
  mode?: string;
  configured: boolean;
  missingEnvVars: string[];
  hasBinding?: boolean;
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

let lastUploadDiagnostics: UploadDiagnosticInfo | null = null;

export function getLastUploadDiagnostics(): UploadDiagnosticInfo | null {
  return lastUploadDiagnostics;
}

function recordUploadDiagnostics(info: UploadDiagnosticInfo) {
  lastUploadDiagnostics = info;
  if (info.safeError) {
    console.error("[STORAGE UPLOAD DIAGNOSTICS]", info);
  } else {
    console.info("[STORAGE UPLOAD DIAGNOSTICS]", info);
  }
}

function validateClientImageFile(file: File, maxSizeMb: number, endpoint: string, folder: StorageFolder) {
  if (!file) {
    const err = new StorageUploadError({
      message: "No image file selected.",
      status: 0,
      endpoint,
      stage: "client-validation",
      reachedServer: false,
    });
    recordUploadDiagnostics({
      timestamp: new Date().toISOString(),
      endpoint,
      method: "POST",
      folder,
      status: 0,
      stage: "client-validation",
      reachedServer: false,
      safeError: err.message,
    });
    throw err;
  }
  const mime = (file.type || "").toLowerCase();
  const nameLower = (file.name || "").toLowerCase();
  const hasValidExt = [".jpg", ".jpeg", ".png", ".webp"].some((ext) => nameLower.endsWith(ext));
  if (!ALLOWED_IMAGE_MIMES.has(mime) && !hasValidExt) {
    const err = new StorageUploadError({
      message: "Unsupported file type. Please select a JPG, JPEG, PNG, or WebP image.",
      status: 0,
      endpoint,
      stage: "client-validation",
      reachedServer: false,
    });
    recordUploadDiagnostics({
      timestamp: new Date().toISOString(),
      endpoint,
      method: "POST",
      folder,
      status: 0,
      stage: "client-validation",
      reachedServer: false,
      safeError: err.message,
    });
    throw err;
  }
  const maxBytes = maxSizeMb * 1024 * 1024;
  if (file.size > maxBytes) {
    const err = new StorageUploadError({
      message: `Image exceeds ${maxSizeMb}MB limit. Please choose a smaller image.`,
      status: 0,
      endpoint,
      stage: "client-validation",
      reachedServer: false,
    });
    recordUploadDiagnostics({
      timestamp: new Date().toISOString(),
      endpoint,
      method: "POST",
      folder,
      status: 0,
      stage: "client-validation",
      reachedServer: false,
      safeError: err.message,
    });
    throw err;
  }
}

async function getAuthBearerToken(endpoint: string, folder: StorageFolder): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    const err = new StorageUploadError({
      message: "Authentication required. Please sign in to upload images.",
      status: 401,
      endpoint,
      stage: "auth-token",
      reachedServer: false,
    });
    recordUploadDiagnostics({
      timestamp: new Date().toISOString(),
      endpoint,
      method: "POST",
      folder,
      status: 401,
      stage: "auth-token",
      reachedServer: false,
      safeError: err.message,
    });
    throw err;
  }
  try {
    return await user.getIdToken();
  } catch (tokenErr: any) {
    const err = new StorageUploadError({
      message: tokenErr?.message || "Failed to acquire authentication session token.",
      status: 401,
      endpoint,
      stage: "auth-token",
      reachedServer: false,
    });
    recordUploadDiagnostics({
      timestamp: new Date().toISOString(),
      endpoint,
      method: "POST",
      folder,
      status: 401,
      stage: "auth-token",
      reachedServer: false,
      safeError: err.message,
    });
    throw err;
  }
}

function sendMultipartUpload(params: {
  endpoint: string;
  file: File;
  token: string;
  folder: StorageFolder;
  onProgress?: UploadProgressCallback;
}): Promise<UploadResult> {
  const { endpoint, file, token, folder, onProgress } = params;

  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("folder", folder);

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
      const status = xhr.status;
      const contentType = (xhr.getResponseHeader("content-type") || "").toLowerCase();
      const apiHeader = xhr.getResponseHeader("x-zerolag-api") === "1";
      const rawText = xhr.responseText || "";
      const trimmed = rawText.trim();

      const looksLikeHtml =
        contentType.includes("text/html") ||
        trimmed.startsWith("<!doctype") ||
        trimmed.startsWith("<!DOCTYPE") ||
        trimmed.startsWith("<html");

      let data: any = {};
      if (!looksLikeHtml && trimmed) {
        try {
          data = JSON.parse(trimmed);
        } catch {
          data = {};
        }
      }

      const reachedServer =
        apiHeader || (!looksLikeHtml && status !== 405 && Boolean(data && (data.url || data.error || data.message)));

      if (status >= 200 && status < 300 && data?.url) {
        if (onProgress) onProgress(100);
        recordUploadDiagnostics({
          timestamp: new Date().toISOString(),
          endpoint,
          method: "POST",
          folder,
          status,
          stage: "completed",
          reachedServer: true,
        });
        resolve({
          url: data.url,
          publicId: data.publicId || data.key || "",
          key: data.key || data.publicId || "",
          folder: (data.folder || folder || "products") as StorageFolder,
          size: data.size,
          originalSize: data.originalSize,
          width: data.width,
          height: data.height,
          mimeType: data.mimeType,
        });
        return;
      }

      let safeMessage = data?.error || data?.message || "";
      if (status === 405) {
        safeMessage =
          safeMessage ||
          `HTTP 405 Method Not Allowed at ${endpoint}. Your static web host rejected POST /api/* because the backend upload handler (Cloudflare Pages Functions, Vercel API, or Node Express server) is not active on that origin.`;
      } else if (looksLikeHtml || status === 404) {
        safeMessage =
          safeMessage ||
          `Upload API route ${endpoint} returned ${looksLikeHtml ? "HTML" : `HTTP ${status}`} instead of JSON. Ensure backend /api routes are deployed or VITE_API_BASE_URL is configured.`;
      } else if (status === 401) {
        safeMessage = safeMessage || "Unauthorized (HTTP 401). Please sign in again to upload images.";
      } else if (status === 403) {
        safeMessage = safeMessage || "Forbidden (HTTP 403). Administrative privileges are required for this upload.";
      } else if (status === 503) {
        safeMessage =
          safeMessage ||
          "Cloudflare R2 credentials are missing on the server (HTTP 503). Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY (or R2_BUCKET binding).";
      } else if (!safeMessage) {
        safeMessage = `Upload failed with HTTP ${status}`;
      }

      recordUploadDiagnostics({
        timestamp: new Date().toISOString(),
        endpoint,
        method: "POST",
        folder,
        status,
        stage: "server-response",
        reachedServer,
        safeError: safeMessage,
      });

      reject(
        new StorageUploadError({
          message: safeMessage,
          status,
          endpoint,
          stage: "server-response",
          reachedServer,
        })
      );
    };

    xhr.onerror = () => {
      const msg = `Network or CORS error while sending POST ${endpoint}. Verify the backend server is reachable and CORS allows this origin.`;
      recordUploadDiagnostics({
        timestamp: new Date().toISOString(),
        endpoint,
        method: "POST",
        folder,
        status: 0,
        stage: "network-send",
        reachedServer: false,
        safeError: msg,
      });
      reject(
        new StorageUploadError({
          message: msg,
          status: 0,
          endpoint,
          stage: "network-send",
          reachedServer: false,
        })
      );
    };

    xhr.send(formData);
  });
}

/**
 * Admin upload helper: sends image to backend /api/admin/storage/upload,
 * validates & optimizes image, and stores in Cloudflare R2.
 */
export async function uploadMedia(
  file: File,
  onProgress?: UploadProgressCallback,
  options?: { folder?: StorageFolder }
): Promise<UploadResult> {
  const folder = options?.folder || "products";
  const endpoint = resolveApiUrl("/api/admin/storage/upload");
  validateClientImageFile(file, 10, endpoint, folder);
  const token = await getAuthBearerToken(endpoint, folder);
  return sendMultipartUpload({
    endpoint,
    file,
    token,
    folder,
    onProgress,
  });
}

/**
 * Authenticated customer upload helper for checkout payment receipts.
 * Routes to /api/storage/upload-receipt -> R2 misc/ folder.
 */
export async function uploadPaymentReceipt(
  file: File,
  onProgress?: UploadProgressCallback
): Promise<UploadResult> {
  const endpoint = resolveApiUrl("/api/storage/upload-receipt");
  validateClientImageFile(file, 8, endpoint, "misc");
  const token = await getAuthBearerToken(endpoint, "misc");
  return sendMultipartUpload({
    endpoint,
    file,
    token,
    folder: "misc",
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
  const endpoint = resolveApiUrl("/api/admin/storage/delete");
  try {
    const token = await getAuthBearerToken(endpoint, "products");
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ url }),
    });
    await parseJsonResponseSafe(res, endpoint, "POST");
  } catch (err: any) {
    console.warn("R2 delete helper warning:", err?.message || err);
  }
}

export async function getStorageStatus(): Promise<StorageStatusResponse> {
  const endpoint = resolveApiUrl("/api/admin/storage/status");
  const token = await getAuthBearerToken(endpoint, "misc");
  const res = await fetch(endpoint, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return (await parseJsonResponseSafe<StorageStatusResponse>(
    res,
    endpoint,
    "GET"
  )) as StorageStatusResponse;
}

export async function fetchImageBackupSnapshot(): Promise<any> {
  const endpoint = resolveApiUrl("/api/admin/storage/backup");
  const token = await getAuthBearerToken(endpoint, "misc");
  const res = await fetch(endpoint, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return parseJsonResponseSafe(res, endpoint, "GET");
}
