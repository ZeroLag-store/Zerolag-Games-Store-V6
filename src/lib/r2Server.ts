import { S3Client, PutObjectCommand, DeleteObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import crypto from "crypto";
import path from "path";
import sharp from "sharp";
import type { StorageFolder } from "./imageUtils";

const ALLOWED_FOLDERS = new Set<StorageFolder>(["products", "categories", "banners", "brands", "misc"]);
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const ALLOWED_SHARP_FORMATS = new Set(["jpeg", "png", "webp"]);

export class R2ConfigurationError extends Error {
  statusCode = 503;
  constructor(message: string) {
    super(message);
    this.name = "R2ConfigurationError";
  }
}

export class ImageValidationError extends Error {
  statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = "ImageValidationError";
  }
}

export interface R2RuntimeConfig {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicUrl: string;
  endpoint: string;
}

export function normalizePublicBaseUrl(raw?: string): string {
  const fallback = "https://images.zerolaggames.com";
  const value = (raw || fallback).trim().replace(/\/+$/, "");
  return value || fallback;
}

export function getR2ConfigStatus() {
  const accountId = (process.env.R2_ACCOUNT_ID || "").trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || "").trim();
  const bucketName = (process.env.R2_BUCKET_NAME || "zerolag-images").trim() || "zerolag-images";
  const publicUrl = normalizePublicBaseUrl(process.env.R2_PUBLIC_URL);

  const missing: string[] = [];
  if (!accountId) missing.push("R2_ACCOUNT_ID");
  if (!accessKeyId) missing.push("R2_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("R2_SECRET_ACCESS_KEY");

  return {
    configured: missing.length === 0,
    missingEnvVars: missing,
    hasAccountId: Boolean(accountId),
    hasAccessKeyId: Boolean(accessKeyId),
    hasSecretAccessKey: Boolean(secretAccessKey),
    bucketName,
    publicUrl,
    endpoint: accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "",
  };
}

function getR2Config(): R2RuntimeConfig {
  const status = getR2ConfigStatus();
  if (!status.configured) {
    throw new R2ConfigurationError(
      `Cloudflare R2 storage is not configured on the server. Missing environment variable(s): ${status.missingEnvVars.join(", ")}`
    );
  }
  return {
    accountId: (process.env.R2_ACCOUNT_ID || "").trim(),
    accessKeyId: (process.env.R2_ACCESS_KEY_ID || "").trim(),
    secretAccessKey: (process.env.R2_SECRET_ACCESS_KEY || "").trim(),
    bucketName: status.bucketName,
    publicUrl: status.publicUrl,
    endpoint: status.endpoint,
  };
}

let cachedS3Client: { key: string; client: S3Client } | null = null;

function getS3Client(config: R2RuntimeConfig): S3Client {
  const cacheKey = `${config.accountId}:${config.accessKeyId}`;
  if (!cachedS3Client || cachedS3Client.key !== cacheKey) {
    cachedS3Client = {
      key: cacheKey,
      client: new S3Client({
        region: "auto",
        endpoint: config.endpoint,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
      }),
    };
  }
  return cachedS3Client.client;
}

export function sanitizeFolder(folder?: unknown): StorageFolder {
  const candidate = String(folder || "products").trim().toLowerCase() as StorageFolder;
  if (ALLOWED_FOLDERS.has(candidate)) {
    return candidate;
  }
  return "products";
}

function sanitizeFilenameSlug(originalName: string): string {
  const baseName = path.basename(originalName || "image", path.extname(originalName || ""));
  const cleaned = baseName
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return cleaned || "image";
}

function getMaxDimensionsForFolder(folder: StorageFolder): { width: number; height: number } {
  switch (folder) {
    case "banners":
      return { width: 1600, height: 1600 };
    case "brands":
      return { width: 512, height: 512 };
    case "categories":
      return { width: 800, height: 800 };
    case "products":
    case "misc":
    default:
      return { width: 1200, height: 1200 };
  }
}

export async function processImageToWebp(params: {
  buffer: Buffer;
  mimeType: string;
  folder: StorageFolder;
}): Promise<{ webpBuffer: Buffer; width: number; height: number; originalSize: number }> {
  const { buffer, mimeType, folder } = params;

  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new ImageValidationError("Uploaded image file is empty.");
  }

  const normalizedMime = (mimeType || "").toLowerCase().trim();
  if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
    throw new ImageValidationError(
      "Unsupported file type. Only JPG, JPEG, PNG, and WebP images are allowed."
    );
  }

  // Decode actual image bytes via sharp to guarantee the file is a genuine image
  let metadata: { format?: string };
  try {
    metadata = await sharp(buffer, { failOn: "error" }).metadata();
  } catch {
    throw new ImageValidationError("Invalid or corrupted image file. Please upload a valid JPG, PNG, or WebP image.");
  }

  if (!metadata.format || !ALLOWED_SHARP_FORMATS.has(metadata.format.toLowerCase())) {
    throw new ImageValidationError(
      "Invalid image content. Decoded file must be JPG, PNG, or WebP."
    );
  }

  const bounds = getMaxDimensionsForFolder(folder);
  const transformed = await sharp(buffer)
    .rotate()
    .resize({
      width: bounds.width,
      height: bounds.height,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 84, effort: 4 })
    .toBuffer({ resolveWithObject: true });

  return {
    webpBuffer: transformed.data,
    width: transformed.info.width,
    height: transformed.info.height,
    originalSize: buffer.length,
  };
}

export async function uploadImageToR2(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  folder: StorageFolder;
  keyPrefix?: string;
}): Promise<{
  url: string;
  key: string;
  folder: StorageFolder;
  size: number;
  originalSize: number;
  width: number;
  height: number;
  mimeType: string;
}> {
  const config = getR2Config();
  const folder = sanitizeFolder(params.folder);

  const processed = await processImageToWebp({
    buffer: params.buffer,
    mimeType: params.mimeType,
    folder,
  });

  const slug = sanitizeFilenameSlug(params.originalName);
  const prefixPart = params.keyPrefix ? `${sanitizeFilenameSlug(params.keyPrefix)}-` : "";
  const uniqueSuffix = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const key = `${folder}/${prefixPart}${slug}-${uniqueSuffix}.webp`;

  const s3 = getS3Client(config);

  await s3.send(
    new PutObjectCommand({
      Bucket: config.bucketName,
      Key: key,
      Body: processed.webpBuffer,
      ContentType: "image/webp",
      CacheControl: "public, max-age=31536000, immutable",
    })
  );

  // Verify uploaded object is present in R2 before returning URL
  await s3.send(
    new HeadObjectCommand({
      Bucket: config.bucketName,
      Key: key,
    })
  );

  return {
    url: `${config.publicUrl}/${key}`,
    key,
    folder,
    size: processed.webpBuffer.length,
    originalSize: processed.originalSize,
    width: processed.width,
    height: processed.height,
    mimeType: "image/webp",
  };
}

export function extractR2KeyFromUrl(inputUrl?: string | null): string | null {
  if (!inputUrl || typeof inputUrl !== "string") return null;
  const trimmed = inputUrl.trim();
  if (!trimmed) return null;

  const configuredPublicUrl = normalizePublicBaseUrl(process.env.R2_PUBLIC_URL);
  let configuredHostname = "images.zerolaggames.com";
  try {
    configuredHostname = new URL(configuredPublicUrl).hostname.toLowerCase();
  } catch {
    configuredHostname = "images.zerolaggames.com";
  }

  try {
    const parsed = new URL(trimmed);
    const hostname = parsed.hostname.toLowerCase();
    if (hostname !== configuredHostname && hostname !== "images.zerolaggames.com") {
      return null;
    }
    if (trimmed.includes("..") || trimmed.toLowerCase().includes("%2e%2e")) {
      return null;
    }
    const cleanKey = decodeURIComponent(parsed.pathname).replace(/^\/+/, "");
    if (!cleanKey || cleanKey.includes("..")) {
      return null;
    }
    return cleanKey;
  } catch {
    return null;
  }
}

export async function deleteR2ObjectByKey(key: string): Promise<void> {
  const cleanKey = key.replace(/^\/+/, "").trim();
  if (!cleanKey || cleanKey.includes("..")) {
    throw new ImageValidationError("Invalid R2 object key.");
  }

  const config = getR2Config();
  const s3 = getS3Client(config);

  await s3.send(
    new DeleteObjectCommand({
      Bucket: config.bucketName,
      Key: cleanKey,
    })
  );
}
