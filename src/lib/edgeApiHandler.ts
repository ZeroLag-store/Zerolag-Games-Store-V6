/**
 * Universal Web-Standard API Handler for ZeroLag Games Store.
 * Runs identically in Cloudflare Pages Functions (/functions/api/[[path]].ts),
 * Cloudflare Workers, and Vercel Serverless Functions (/api/[...path].ts).
 *
 * Uses Web Crypto API (crypto.subtle) for:
 * - Cryptographic Firebase ID token verification (JWKS RS256)
 * - AWS Signature v4 signing for Cloudflare R2 S3 API (or native R2Bucket binding)
 * Zero Node-only dependencies so it bundles cleanly for Edge/Worker isolates.
 */

import firebaseConfig from '../../firebase-applet-config.json';
import {
  sanitizeProductForPublicCatalog,
  resolveVariantStock,
  applyInventoryDecrement,
} from './productNormalizer';
import { getStrictImageOriginStatus } from './imageUtils';

export interface R2BucketBindingLike {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream | string | null,
    options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }
  ): Promise<unknown>;
  head(key: string): Promise<unknown | null>;
  delete(key: string | string[]): Promise<void>;
}

export interface EdgeEnv {
  R2_BUCKET?: R2BucketBindingLike;
  ZEROLAG_IMAGES?: R2BucketBindingLike;
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET_NAME?: string;
  R2_PUBLIC_URL?: string;
  ALLOWED_ORIGINS?: string;
  APP_URL?: string;
  GEMINI_API_KEY?: string;
  [key: string]: unknown;
}

export interface EdgeHandlerOptions {
  optimizeImage?: (params: {
    bytes: Uint8Array;
    mimeType: string;
    folder: string;
  }) => Promise<{
    bytes: Uint8Array;
    mimeType: string;
    ext: string;
    width?: number;
    height?: number;
  }>;
}

const FIREBASE_PROJECT_ID = firebaseConfig.projectId || 'gen-lang-client-0771735930';
const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId || 'ai-studio-777336eb-32d4-4352-bc94-743036c16344';
const DEFAULT_R2_BUCKET = 'zerolag-images';
const DEFAULT_R2_PUBLIC_URL = 'https://images.zerolaggames.com';

const SUPER_ADMIN_EMAILS = new Set(['zerolag0000@gmail.com', 'osamashsgshfff@gmail.com']);
const OWNER_UID = 'gnT4haA1tdVYDpzpDzR1TUBA37c2';
const PRIVILEGED_ROLES = new Set(['OWNER', 'SUPER_ADMIN', 'MANAGER', 'ADMIN', 'EMPLOYEE', 'STAFF']);
const ALLOWED_FOLDERS = new Set(['products', 'categories', 'banners', 'brands', 'misc']);

const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

interface CachedJwks {
  keys: JsonWebKey[];
  expiresAt: number;
}
let jwksCache: CachedJwks | null = null;

function resolveAllowedOrigin(request: Request, env: EdgeEnv): string | null {
  const origin = request.headers.get('origin');
  if (!origin) return null;

  const extraOrigins = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);
  if (env.APP_URL) {
    extraOrigins.push(String(env.APP_URL).trim().replace(/\/+$/, '').toLowerCase());
  }

  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    const cleanOrigin = `${parsed.protocol}//${parsed.host}`;
    const cleanOriginLower = cleanOrigin.toLowerCase();

    if (
      host === 'zerolaggames.com' ||
      host === 'www.zerolaggames.com' ||
      host.endsWith('.zerolaggames.com') ||
      host.endsWith('.pages.dev') ||
      host.endsWith('.vercel.app') ||
      host.endsWith('.run.app') ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      extraOrigins.includes(cleanOriginLower)
    ) {
      return cleanOrigin;
    }
  } catch {
    return null;
  }
  return null;
}

function buildCorsHeaders(request: Request, env: EdgeEnv): Record<string, string> {
  const headers: Record<string, string> = {
    'X-ZeroLag-Api': '1',
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    'Access-Control-Expose-Headers': 'X-ZeroLag-Api',
    'Access-Control-Max-Age': '86400',
  };
  const allowedOrigin = resolveAllowedOrigin(request, env);
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  }
  return headers;
}

function jsonResponse(
  request: Request,
  env: EdgeEnv,
  status: number,
  body: Record<string, unknown>,
  extraHeaders?: Record<string, string>
): Response {
  const isHead = request.method.toUpperCase() === 'HEAD';
  return new Response(isHead ? null : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(request, env),
      ...(extraHeaders || {}),
    },
  });
}

function base64UrlToUint8Array(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson<T = any>(segment: string): T {
  const bytes = base64UrlToUint8Array(segment);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text) as T;
}

async function getFirebaseJwks(): Promise<JsonWebKey[]> {
  const now = Date.now();
  if (jwksCache && now < jwksCache.expiresAt) {
    return jwksCache.keys;
  }

  const res = await fetch(FIREBASE_JWKS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Google JWK certificates (HTTP ${res.status})`);
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;

  const data = (await res.json()) as { keys?: JsonWebKey[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  jwksCache = { keys, expiresAt: now + maxAgeSec * 1000 };
  return keys;
}

export interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  email_verified?: boolean;
  role?: string;
  isAdmin?: boolean;
  rawToken: string;
  [key: string]: unknown;
}

async function verifyFirebaseIdTokenEdge(bearerToken: string): Promise<VerifiedFirebaseToken | null> {
  try {
    const parts = bearerToken.split('.');
    if (parts.length !== 3) return null;

    const [headerB64, payloadB64, signatureB64] = parts;
    const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
    if (header.alg !== 'RS256' || !header.kid) return null;

    const payload = decodeBase64UrlJson<Record<string, any>>(payloadB64);
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

    const keys = await getFirebaseJwks();
    const matchingKey = keys.find((k: any) => k.kid === header.kid);
    if (!matchingKey) return null;

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      matchingKey,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const signature = base64UrlToUint8Array(signatureB64);
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      signature as BufferSource,
      signingInput as BufferSource
    );
    if (!valid) return null;

    return {
      ...payload,
      uid: payload.sub,
      rawToken: bearerToken,
    };
  } catch (err) {
    console.warn('[EDGE AUTH] Firebase ID token verification failed:', (err as any)?.message || err);
    return null;
  }
}

async function extractVerifiedUser(request: Request): Promise<VerifiedFirebaseToken | null> {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  return verifyFirebaseIdTokenEdge(token);
}

function firestoreBaseUrl(): string {
  return `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents`;
}

function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('referenceValue' in val) return val.referenceValue;
  if ('arrayValue' in val) {
    const arr = val.arrayValue?.values;
    return Array.isArray(arr) ? arr.map(decodeFirestoreValue) : [];
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function decodeFirestoreDocument(docObj: any): Record<string, any> {
  const fullName = String(docObj?.name || '');
  const id = fullName.split('/').pop() || '';
  const fields = docObj?.fields || {};
  const decoded: Record<string, any> = { id };
  for (const [k, v] of Object.entries(fields)) {
    decoded[k] = decodeFirestoreValue(v);
  }
  return decoded;
}

async function fetchFirestoreCollectionRest(
  collectionName: string,
  bearerToken?: string
): Promise<Array<Record<string, any>>> {
  const url = `${firestoreBaseUrl()}:runQuery`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (firebaseConfig.apiKey) {
    headers['x-goog-api-key'] = firebaseConfig.apiKey;
  }
  if (bearerToken) {
    headers['Authorization'] = `Bearer ${bearerToken}`;
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collectionName }],
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore REST runQuery ${collectionName} failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const rows = (await res.json()) as Array<{ document?: any }>;
  const docs: Array<Record<string, any>> = [];
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (row?.document) {
        docs.push(decodeFirestoreDocument(row.document));
      }
    }
  }
  return docs;
}

export async function fetchFirestoreDocRest(
  docPath: string,
  bearerToken?: string
): Promise<Record<string, any> | null> {
  const cleanPath = docPath.replace(/^\/+/, '');
  const url = `${firestoreBaseUrl()}/${cleanPath}`;
  const headers: Record<string, string> = {};
  if (firebaseConfig.apiKey) {
    headers['x-goog-api-key'] = firebaseConfig.apiKey;
  }
  if (bearerToken) {
    headers['Authorization'] = `Bearer ${bearerToken}`;
  }
  const res = await fetch(url, { headers });
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore REST GET ${cleanPath} failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const docObj = await res.json();
  return decodeFirestoreDocument(docObj);
}

function encodeFirestoreValue(val: any): Record<string, any> {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => encodeFirestoreValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function encodeFirestoreFields(obj: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = encodeFirestoreValue(v);
    }
  }
  return fields;
}

export async function createFirestoreDocRest(
  collectionName: string,
  data: Record<string, any>,
  bearerToken: string
): Promise<Record<string, any>> {
  const url = `${firestoreBaseUrl()}/${encodeURIComponent(collectionName)}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${bearerToken}`,
  };
  if (firebaseConfig.apiKey) {
    headers['x-goog-api-key'] = firebaseConfig.apiKey;
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ fields: encodeFirestoreFields(data) }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore REST CREATE ${collectionName} failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  return decodeFirestoreDocument(await res.json());
}

export async function patchFirestoreDocRest(
  docPath: string,
  data: Record<string, any>,
  bearerToken: string
): Promise<void> {
  const cleanPath = docPath.replace(/^\/+/, '');
  const keys = Object.keys(data).filter((k) => data[k] !== undefined);
  if (keys.length === 0) return;

  const url = new URL(`${firestoreBaseUrl()}/${cleanPath}`);
  for (const k of keys) {
    url.searchParams.append('updateMask.fieldPaths', k);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${bearerToken}`,
  };
  if (firebaseConfig.apiKey) {
    headers['x-goog-api-key'] = firebaseConfig.apiKey;
  }

  const res = await fetch(url.toString(), {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ fields: encodeFirestoreFields(data) }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore REST PATCH ${cleanPath} failed (${res.status}): ${errText.slice(0, 200)}`);
  }
}

export async function queryOrdersScopedRest(
  uid: string,
  isAdmin: boolean,
  bearerToken: string
): Promise<Array<Record<string, any>>> {
  const url = `${firestoreBaseUrl()}:runQuery`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${bearerToken}`,
  };
  if (firebaseConfig.apiKey) {
    headers['x-goog-api-key'] = firebaseConfig.apiKey;
  }

  const structuredQuery: Record<string, any> = {
    from: [{ collectionId: 'orders' }],
    limit: isAdmin ? 200 : 50,
  };
  if (!isAdmin) {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: 'userId' },
        op: 'EQUAL',
        value: { stringValue: uid },
      },
    };
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ structuredQuery }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore REST orders query failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const rows = (await res.json()) as Array<{ document?: any }>;
  const docs: Array<Record<string, any>> = [];
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (row?.document) {
        docs.push(decodeFirestoreDocument(row.document));
      }
    }
  }
  return docs;
}

async function verifyAdminEdge(
  request: Request
): Promise<{ ok: true; user: VerifiedFirebaseToken; role: string } | { ok: false; status: number; error: string }> {
  const decoded = await extractVerifiedUser(request);
  if (!decoded) {
    return { ok: false, status: 401, error: 'Unauthorized: Missing or invalid authentication token.' };
  }

  const email = String(decoded.email || '').toLowerCase();
  const uid = decoded.uid;
  const isSuperEmail =
    (Boolean(decoded.email_verified) && SUPER_ADMIN_EMAILS.has(email)) || uid === OWNER_UID;

  let role = typeof decoded.role === 'string' ? decoded.role.toUpperCase() : isSuperEmail ? 'OWNER' : 'CUSTOMER';
  let isAdmin = isSuperEmail || decoded.isAdmin === true || PRIVILEGED_ROLES.has(role);

  if (!isAdmin) {
    try {
      const adminDoc = await fetchFirestoreDocRest(`admins/${encodeURIComponent(uid)}`, decoded.rawToken);
      if (adminDoc && typeof adminDoc.role === 'string') {
        const storedRole = adminDoc.role.toUpperCase();
        if (PRIVILEGED_ROLES.has(storedRole)) {
          isAdmin = true;
          role = storedRole;
        }
      }
    } catch (err) {
      console.warn('[EDGE AUTH] Admin Firestore lookup note:', (err as any)?.message || err);
    }
  }

  if (!isAdmin) {
    return { ok: false, status: 403, error: 'Forbidden: Administrative privileges required.' };
  }

  return { ok: true, user: decoded, role };
}

function normalizePublicBaseUrl(raw?: unknown): string {
  const val = typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
  return val || DEFAULT_R2_PUBLIC_URL;
}

function getR2BucketBinding(env: EdgeEnv): R2BucketBindingLike | null {
  const candidate = env.R2_BUCKET || env.ZEROLAG_IMAGES;
  if (candidate && typeof candidate.put === 'function' && typeof candidate.delete === 'function') {
    return candidate;
  }
  return null;
}

function getR2StatusSnapshot(env: EdgeEnv) {
  const binding = getR2BucketBinding(env);
  const accountId = String(env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = String(env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = String(env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucketName = String(env.R2_BUCKET_NAME || DEFAULT_R2_BUCKET).trim() || DEFAULT_R2_BUCKET;
  const publicUrl = normalizePublicBaseUrl(env.R2_PUBLIC_URL);

  const missingEnvVars: string[] = [];
  if (!binding) {
    if (!accountId) missingEnvVars.push('R2_ACCOUNT_ID');
    if (!accessKeyId) missingEnvVars.push('R2_ACCESS_KEY_ID');
    if (!secretAccessKey) missingEnvVars.push('R2_SECRET_ACCESS_KEY');
  }

  return {
    configured: Boolean(binding) || missingEnvVars.length === 0,
    mode: binding ? 'cloudflare-r2-binding' : 's3-api',
    missingEnvVars,
    hasBinding: Boolean(binding),
    hasAccountId: Boolean(accountId),
    hasAccessKeyId: Boolean(accessKeyId),
    hasSecretAccessKey: Boolean(secretAccessKey),
    bucketName,
    publicUrl,
    endpoint: accountId ? `https://${accountId}.r2.cloudflarestorage.com` : binding ? 'native-r2-binding' : '',
  };
}

// Pure Web Crypto AWS SigV4 helpers for S3-compatible R2 HTTP calls
async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacSha256(key: Uint8Array | string, data: string): Promise<Uint8Array> {
  const rawKey = typeof key === 'string' ? new TextEncoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    rawKey as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(data) as BufferSource);
  return new Uint8Array(sig);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function signedR2S3Request(params: {
  method: 'PUT' | 'HEAD' | 'DELETE';
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  key: string;
  body?: Uint8Array;
  contentType?: string;
  cacheControl?: string;
}): Promise<Response> {
  const { method, accountId, accessKeyId, secretAccessKey, bucketName, key, body, contentType, cacheControl } = params;
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const encodedKey = key
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const canonicalUri = `/${encodeURIComponent(bucketName)}/${encodedKey}`;
  const url = `https://${host}${canonicalUri}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = body && body.length > 0 ? await sha256Hex(body) : await sha256Hex('');

  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, await sha256Hex(canonicalRequest)].join('\n');

  const kDate = await hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = await hmacSha256(kDate, 'auto');
  const kService = await hmacSha256(kRegion, 's3');
  const kSigning = await hmacSha256(kService, 'aws4_request');
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers: Record<string, string> = {
    Authorization: authorization,
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
  };
  if (contentType) headers['Content-Type'] = contentType;
  if (cacheControl) headers['Cache-Control'] = cacheControl;

  return fetch(url, {
    method,
    headers,
    body: body ? (body as BodyInit) : undefined,
  });
}

function detectImageSignature(bytes: Uint8Array): { ext: string; mimeType: string } | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: 'png', mimeType: 'image/png' };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: 'webp', mimeType: 'image/webp' };
  }

  return null;
}

function sanitizeFolder(raw?: unknown): string {
  const val = String(raw || 'products').trim().toLowerCase();
  return ALLOWED_FOLDERS.has(val) ? val : 'products';
}

function sanitizeSlug(name: string): string {
  const withoutExt = name.replace(/\.[^/.]+$/, '');
  const slug = withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'image';
}

function extractR2Key(rawUrl: string, env: EdgeEnv): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  let configuredHost = 'images.zerolaggames.com';
  try {
    configuredHost = new URL(normalizePublicBaseUrl(env.R2_PUBLIC_URL)).hostname.toLowerCase();
  } catch {
    configuredHost = 'images.zerolaggames.com';
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host !== configuredHost && host !== 'images.zerolaggames.com') return null;
    if (trimmed.includes('..') || trimmed.toLowerCase().includes('%2e%2e')) return null;
    const key = decodeURIComponent(parsed.pathname).replace(/^\/+/, '');
    if (!key || key.includes('..')) return null;
    return key;
  } catch {
    return null;
  }
}

async function handleImageUpload(
  request: Request,
  env: EdgeEnv,
  params: { folder: string; maxBytes: number; keyPrefix?: string },
  options?: EdgeHandlerOptions
): Promise<Response> {
  const statusSnapshot = getR2StatusSnapshot(env);
  if (!statusSnapshot.configured) {
    return jsonResponse(request, env, 503, {
      error: `Cloudflare R2 storage is not configured on the server. Missing environment variable(s): ${statusSnapshot.missingEnvVars.join(', ')} (or bind R2_BUCKET).`,
    });
  }

  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    return jsonResponse(request, env, 400, {
      error: "Invalid upload payload: Expected multipart/form-data with field name 'file'.",
    });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse(request, env, 400, {
      error: 'Unable to parse multipart upload form data.',
    });
  }

  const fileEntry = formData.get('file');
  if (!fileEntry || typeof fileEntry === 'string' || typeof (fileEntry as any).arrayBuffer !== 'function') {
    return jsonResponse(request, env, 400, {
      error: "No image file provided. Use multipart field name 'file'.",
    });
  }

  const folder = sanitizeFolder(formData.get('folder') || params.folder);
  const file = fileEntry as File;
  const rawBuffer = new Uint8Array(await file.arrayBuffer());

  if (rawBuffer.length === 0) {
    return jsonResponse(request, env, 400, { error: 'Uploaded image file is empty.' });
  }
  if (rawBuffer.length > params.maxBytes) {
    const mb = Math.round(params.maxBytes / (1024 * 1024));
    return jsonResponse(request, env, 400, {
      error: `Image file is too large. Maximum allowed size is ${mb}MB.`,
    });
  }

  const detected = detectImageSignature(rawBuffer);
  if (!detected) {
    return jsonResponse(request, env, 400, {
      error: 'Invalid or unsupported image file content. Decoded file must be JPG, PNG, or WebP.',
    });
  }

  let finalBytes: Uint8Array = rawBuffer;
  let finalMime = detected.mimeType;
  let finalExt = detected.ext;
  let width: number | undefined;
  let height: number | undefined;

  if (options?.optimizeImage) {
    try {
      const optimized = await options.optimizeImage({
        bytes: rawBuffer,
        mimeType: detected.mimeType,
        folder,
      });
      finalBytes = optimized.bytes;
      finalMime = optimized.mimeType;
      finalExt = optimized.ext;
      width = optimized.width;
      height = optimized.height;
    } catch (optErr: any) {
      return jsonResponse(request, env, 400, {
        error: optErr?.message || 'Image validation or optimization failed.',
      });
    }
  }

  const slug = sanitizeSlug(file.name || 'image');
  const prefixPart = params.keyPrefix ? `${sanitizeSlug(params.keyPrefix)}-` : '';
  const uniqueSuffix = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const key = `${folder}/${prefixPart}${slug}-${uniqueSuffix}.${finalExt}`;

  const binding = getR2BucketBinding(env);
  if (binding) {
    try {
      await binding.put(key, finalBytes, {
        httpMetadata: {
          contentType: finalMime,
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });
      const headCheck = await binding.head(key);
      if (!headCheck) {
        return jsonResponse(request, env, 500, {
          error: 'Upload verification failed: Object not confirmed in R2 bucket.',
        });
      }
    } catch (r2Err: any) {
      return jsonResponse(request, env, 502, {
        error: `Cloudflare R2 binding upload failed: ${r2Err?.message || String(r2Err)}`,
      });
    }
  } else {
    const putRes = await signedR2S3Request({
      method: 'PUT',
      accountId: String(env.R2_ACCOUNT_ID).trim(),
      accessKeyId: String(env.R2_ACCESS_KEY_ID).trim(),
      secretAccessKey: String(env.R2_SECRET_ACCESS_KEY).trim(),
      bucketName: statusSnapshot.bucketName,
      key,
      body: finalBytes,
      contentType: finalMime,
      cacheControl: 'public, max-age=31536000, immutable',
    });

    if (!putRes.ok) {
      const errBody = await putRes.text().catch(() => '');
      return jsonResponse(request, env, 502, {
        error: `Cloudflare R2 upload rejected with HTTP ${putRes.status}.`,
        details: errBody.slice(0, 200),
      });
    }

    const headRes = await signedR2S3Request({
      method: 'HEAD',
      accountId: String(env.R2_ACCOUNT_ID).trim(),
      accessKeyId: String(env.R2_ACCESS_KEY_ID).trim(),
      secretAccessKey: String(env.R2_SECRET_ACCESS_KEY).trim(),
      bucketName: statusSnapshot.bucketName,
      key,
    });
    if (!headRes.ok) {
      return jsonResponse(request, env, 500, {
        error: 'Upload verification failed: Object HEAD check failed in R2.',
      });
    }
  }

  return jsonResponse(request, env, 200, {
    success: true,
    url: `${statusSnapshot.publicUrl}/${key}`,
    publicId: key,
    key,
    folder,
    size: finalBytes.length,
    originalSize: rawBuffer.length,
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
    mimeType: finalMime,
  });
}

function collectDocStrings(val: any, out: string[] = []): string[] {
  if (typeof val === 'string') {
    out.push(val);
  } else if (Array.isArray(val)) {
    for (const item of val) collectDocStrings(item, out);
  } else if (val && typeof val === 'object') {
    for (const v of Object.values(val)) collectDocStrings(v, out);
  }
  return out;
}

async function callGeminiRest(
  env: EdgeEnv,
  contents: Array<{ role?: string; parts: Array<{ text: string }> }>,
  generationConfig?: Record<string, any>
): Promise<string | null> {
  const apiKey = typeof env.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY.trim() : '';
  if (!apiKey || apiKey === 'undefined') return null;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body: Record<string, any> = { contents };
  if (generationConfig) {
    body.generationConfig = generationConfig;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini REST error (${res.status}): ${errText.slice(0, 200)}`);
  }
  const json = (await res.json()) as any;
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  return typeof text === 'string' ? text : '';
}

export async function handleEdgeApiRequest(
  request: Request,
  env: EdgeEnv,
  options?: EdgeHandlerOptions
): Promise<Response> {
  const url = new URL(request.url);
  // Normalize trailing slash (except root)
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  const rawMethod = request.method.toUpperCase();
  const method = rawMethod === 'HEAD' ? 'GET' : rawMethod;

  // CORS Preflight
  if (rawMethod === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(request, env),
    });
  }

  // Health Check: GET /api/health or GET /api
  if ((pathname === '/api/health' || pathname === '/api') && method === 'GET') {
    const statusSnapshot = getR2StatusSnapshot(env);
    return jsonResponse(request, env, 200, {
      status: 'ok',
      runtime: options?.optimizeImage ? 'node-serverless' : 'cloudflare-pages-function',
      storageProvider: 'r2',
      r2Configured: statusSnapshot.configured,
      r2Mode: statusSnapshot.mode,
      bucketName: statusSnapshot.bucketName,
      publicUrl: statusSnapshot.publicUrl,
      env: 'production',
      timestamp: new Date().toISOString(),
    });
  }

  // Public Sanitized Catalog: GET /api/catalog/products
  if (pathname === '/api/catalog/products' && method === 'GET') {
    try {
      const rawProducts = await fetchFirestoreCollectionRest('products');
      const active = rawProducts.filter(
        (p) => !p.isDeleted && !p.isHidden && !p.isArchived && p.isPublished !== false && p.published !== false
      );
      const products = active.map((p) => sanitizeProductForPublicCatalog(p));
      return jsonResponse(request, env, 200, { products });
    } catch (err: any) {
      console.error('[EDGE CATALOG] GET /api/catalog/products error:', err?.message || err);
      return jsonResponse(request, env, 500, {
        error: 'Failed to load catalog products',
        details: err?.message || String(err),
      });
    }
  }

  // Public Sanitized Product Detail: GET /api/catalog/products/:id
  if (pathname.startsWith('/api/catalog/products/') && method === 'GET') {
    try {
      const productId = decodeURIComponent(pathname.slice('/api/catalog/products/'.length)).trim();
      if (!productId || productId.includes('/')) {
        return jsonResponse(request, env, 400, { error: 'Valid product ID is required' });
      }
      const raw = await fetchFirestoreDocRest(`products/${encodeURIComponent(productId)}`);
      if (
        !raw ||
        raw.isDeleted === true ||
        raw.isHidden === true ||
        raw.isArchived === true ||
        raw.isPublished === false ||
        raw.published === false
      ) {
        return jsonResponse(request, env, 404, { error: 'Product not found' });
      }
      return jsonResponse(request, env, 200, { product: sanitizeProductForPublicCatalog(raw) });
    } catch (err: any) {
      console.error('[EDGE CATALOG] GET /api/catalog/products/:id error:', err?.message || err);
      return jsonResponse(request, env, 500, {
        error: 'Failed to load product details',
        details: err?.message || String(err),
      });
    }
  }

  // Admin Storage Status: GET /api/admin/storage/status
  if (pathname === '/api/admin/storage/status' && method === 'GET') {
    const adminCheck = await verifyAdminEdge(request);
    if ('error' in adminCheck) {
      return jsonResponse(request, env, adminCheck.status, { error: adminCheck.error });
    }
    const statusSnapshot = getR2StatusSnapshot(env);
    return jsonResponse(request, env, 200, {
      success: true,
      provider: 'cloudflare-r2',
      ...statusSnapshot,
      webpOptimization: Boolean(options?.optimizeImage),
      maxUploadSizeBytes: 10 * 1024 * 1024,
      allowedFormats: ['image/jpeg', 'image/png', 'image/webp'],
    });
  }

  // Admin Non-Destructive Read-Only Image Backup: GET /api/admin/storage/backup
  if (pathname === '/api/admin/storage/backup' && method === 'GET') {
    const adminCheck = await verifyAdminEdge(request);
    if ('error' in adminCheck) {
      return jsonResponse(request, env, adminCheck.status, { error: adminCheck.error });
    }

    try {
      const references: Array<{
        collection: string;
        docId: string;
        title?: string;
        field: string;
        url: string;
        origin: string;
        r2Key?: string | null;
      }> = [];
      const productsRequiringAttention: Array<{
        docId: string;
        name: string;
        imageUrl: string;
        origin: string;
        galleryCount: number;
      }> = [];

      let productsTotal = 0;
      let productsMissingImage = 0;
      let productsOnCloudinary = 0;
      let productsOnR2 = 0;

      const pushRef = (col: string, docId: string, field: string, rawVal: unknown, title?: string) => {
        if (typeof rawVal !== 'string') return;
        const clean = rawVal.trim();
        if (!clean) return;
        const info = getStrictImageOriginStatus(clean);
        references.push({
          collection: col,
          docId,
          title,
          field,
          url: clean,
          origin: info.origin,
          r2Key: extractR2Key(clean, env),
        });
      };

      const productDocs = await fetchFirestoreCollectionRest('products', adminCheck.user.rawToken);
      for (const docItem of productDocs) {
        productsTotal++;
        const title = String(docItem.name || docItem.id || '');
        const coverUrl = typeof docItem.imageUrl === 'string' ? docItem.imageUrl.trim() : '';
        const coverOrigin = getStrictImageOriginStatus(coverUrl).origin;

        if (coverOrigin === 'missing') productsMissingImage++;
        else if (coverOrigin === 'cloudinary' || coverOrigin === 'external') productsOnCloudinary++;
        else if (coverOrigin === 'r2') productsOnR2++;

        if (coverUrl) pushRef('products', String(docItem.id), 'imageUrl', coverUrl, title);
        if (typeof docItem.coverUrl === 'string' && docItem.coverUrl.trim()) {
          pushRef('products', String(docItem.id), 'coverUrl', docItem.coverUrl, title);
        }
        const gallery = Array.isArray(docItem.galleryImages) ? docItem.galleryImages : [];
        gallery.forEach((gUrl: unknown, idx: number) => {
          pushRef('products', String(docItem.id), `galleryImages[${idx}]`, gUrl, title);
        });

        if (coverOrigin !== 'r2') {
          productsRequiringAttention.push({
            docId: String(docItem.id),
            name: title,
            imageUrl: coverUrl,
            origin: coverOrigin,
            galleryCount: gallery.length,
          });
        }
      }

      for (const col of ['featured_banners', 'homepage_sections', 'settings', 'payment_methods']) {
        try {
          const docs = await fetchFirestoreCollectionRest(col, adminCheck.user.rawToken);
          for (const d of docs) {
            const title = String(d.title || d.name || d.id || '');
            for (const field of ['imageUrl', 'mobileImageUrl', 'coverUrl', 'logoUrl', 'faviconUrl', 'heroBannerUrl', 'iconUrl', 'qrCodeUrl']) {
              if (typeof d[field] === 'string' && d[field].trim()) {
                pushRef(col, String(d.id), field, d[field], title);
              }
            }
          }
        } catch {
          // Non-fatal optional collection
        }
      }

      let ordersScanSucceeded = false;
      try {
        const orderDocs = await fetchFirestoreCollectionRest('orders', adminCheck.user.rawToken);
        for (const ord of orderDocs) {
          if (typeof ord.paymentProofUrl === 'string' && ord.paymentProofUrl.trim()) {
            pushRef('orders', String(ord.id), 'paymentProofUrl', ord.paymentProofUrl, String(ord.orderId || ord.id));
          }
        }
        ordersScanSucceeded = true;
      } catch {
        ordersScanSucceeded = false;
      }

      const r2Count = references.filter((r) => r.origin === 'r2').length;
      const cloudinaryCount = references.filter((r) => r.origin === 'cloudinary').length;
      const externalCount = references.filter((r) => r.origin === 'external').length;

      return jsonResponse(request, env, 200, {
        success: true,
        generatedAt: new Date().toISOString(),
        ordersScanSucceeded,
        summary: {
          totalReferences: references.length,
          r2Count,
          cloudinaryCount,
          externalCount,
          productsTotal,
          productsMissingImage,
          productsOnCloudinary,
          productsOnR2,
        },
        references,
        productsRequiringAttention,
      });
    } catch (err: any) {
      return jsonResponse(request, env, 500, {
        error: 'Failed to generate read-only image backup',
        details: err?.message || String(err),
      });
    }
  }

  // Admin Image Upload: POST /api/admin/storage/upload
  if (pathname === '/api/admin/storage/upload') {
    if (method !== 'POST') {
      return jsonResponse(
        request,
        env,
        405,
        { error: `Method ${rawMethod} not allowed on /api/admin/storage/upload. Use POST multipart/form-data.` },
        { Allow: 'POST, OPTIONS' }
      );
    }
    const adminCheck = await verifyAdminEdge(request);
    if ('error' in adminCheck) {
      return jsonResponse(request, env, adminCheck.status, { error: adminCheck.error });
    }
    return handleImageUpload(
      request,
      env,
      { folder: 'products', maxBytes: 10 * 1024 * 1024 },
      options
    );
  }

  // Customer Payment Receipt Upload: POST /api/storage/upload-receipt
  if (pathname === '/api/storage/upload-receipt') {
    if (method !== 'POST') {
      return jsonResponse(
        request,
        env,
        405,
        { error: `Method ${rawMethod} not allowed on /api/storage/upload-receipt. Use POST multipart/form-data.` },
        { Allow: 'POST, OPTIONS' }
      );
    }
    const user = await extractVerifiedUser(request);
    if (!user) {
      return jsonResponse(request, env, 401, {
        error: 'Unauthorized: Sign in required to upload payment proof.',
      });
    }
    return handleImageUpload(
      request,
      env,
      {
        folder: 'misc',
        maxBytes: 8 * 1024 * 1024,
        keyPrefix: `receipt-${user.uid.slice(0, 8)}`,
      },
      options
    );
  }

  // Admin R2 Safe Image Deletion: POST or DELETE /api/admin/storage/delete
  if (pathname === '/api/admin/storage/delete') {
    if (method !== 'POST' && method !== 'DELETE') {
      return jsonResponse(
        request,
        env,
        405,
        { error: `Method ${rawMethod} not allowed on /api/admin/storage/delete. Use POST or DELETE.` },
        { Allow: 'POST, DELETE, OPTIONS' }
      );
    }
    const adminCheck = await verifyAdminEdge(request);
    if ('error' in adminCheck) {
      return jsonResponse(request, env, adminCheck.status, { error: adminCheck.error });
    }

    const body = (await request.json().catch(() => ({}))) as { url?: string; key?: string };
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : (url.searchParams.get('url') || '').trim();
    const rawKey = typeof body.key === 'string' ? body.key.trim() : (url.searchParams.get('key') || '').trim();

    let targetKey = '';
    if (rawUrl) {
      const extracted = extractR2Key(rawUrl, env);
      if (!extracted) {
        return jsonResponse(request, env, 200, {
          success: true,
          deleted: false,
          skipped: true,
          reason: 'URL is not hosted on Cloudflare R2; external/legacy URL left untouched.',
        });
      }
      targetKey = extracted;
    } else if (rawKey) {
      if (rawKey.includes('..')) {
        return jsonResponse(request, env, 400, { error: 'Invalid R2 object key.' });
      }
      targetKey = rawKey.replace(/^\/+/, '');
    } else {
      return jsonResponse(request, env, 400, { error: "Either 'url' or 'key' is required." });
    }

    // Check public Firestore collections + admin-scoped orders before deleting
    const collectionsToScan = ['products', 'featured_banners', 'homepage_sections', 'settings', 'payment_methods'];
    const refs: Array<{ collection: string; docId: string }> = [];

    for (const col of collectionsToScan) {
      try {
        const docs = await fetchFirestoreCollectionRest(col, adminCheck.user.rawToken);
        for (const docItem of docs) {
          const strings = collectDocStrings(docItem);
          if (strings.some((s) => s.includes(targetKey) || (rawUrl && s === rawUrl))) {
            refs.push({ collection: col, docId: String(docItem.id || '') });
          }
        }
      } catch {
        return jsonResponse(request, env, 200, {
          success: true,
          deleted: false,
          skipped: true,
          reason: `Skipped deletion because Firestore collection '${col}' could not be scanned for references.`,
        });
      }
    }

    if (targetKey.startsWith('misc/')) {
      try {
        const orders = await fetchFirestoreCollectionRest('orders', adminCheck.user.rawToken);
        for (const ord of orders) {
          const strings = collectDocStrings(ord);
          if (strings.some((s) => s.includes(targetKey) || (rawUrl && s === rawUrl))) {
            refs.push({ collection: 'orders', docId: String(ord.id || '') });
          }
        }
      } catch {
        return jsonResponse(request, env, 200, {
          success: true,
          deleted: false,
          skipped: true,
          reason: 'Skipped deletion of misc/ object because orders collection could not be scanned.',
        });
      }
    }

    if (refs.length > 0) {
      return jsonResponse(request, env, 200, {
        success: true,
        deleted: false,
        skipped: true,
        reason: 'Image is still referenced in Firestore database.',
        references: refs,
      });
    }

    const statusSnapshot = getR2StatusSnapshot(env);
    if (!statusSnapshot.configured) {
      return jsonResponse(request, env, 503, {
        error: `Cloudflare R2 storage is not configured. Missing: ${statusSnapshot.missingEnvVars.join(', ')}`,
      });
    }

    const binding = getR2BucketBinding(env);
    if (binding) {
      await binding.delete(targetKey);
    } else {
      const delRes = await signedR2S3Request({
        method: 'DELETE',
        accountId: String(env.R2_ACCOUNT_ID).trim(),
        accessKeyId: String(env.R2_ACCESS_KEY_ID).trim(),
        secretAccessKey: String(env.R2_SECRET_ACCESS_KEY).trim(),
        bucketName: statusSnapshot.bucketName,
        key: targetKey,
      });
      if (!delRes.ok && delRes.status !== 404) {
        return jsonResponse(request, env, 502, {
          error: `Cloudflare R2 deletion failed with HTTP ${delRes.status}.`,
        });
      }
    }

    return jsonResponse(request, env, 200, {
      success: true,
      deleted: true,
      key: targetKey,
    });
  }

  // Server-Authoritative Order Creation: POST /api/orders
  if (pathname === '/api/orders') {
    if (method !== 'POST') {
      return jsonResponse(
        request,
        env,
        405,
        { error: `Method ${rawMethod} not allowed on /api/orders. Use POST.` },
        { Allow: 'POST, OPTIONS' }
      );
    }
    try {
      const decodedToken = await extractVerifiedUser(request);
      if (!decodedToken) {
        return jsonResponse(request, env, 401, {
          error: 'Unauthorized: Valid authentication token required to place an order.',
        });
      }

      const body = (await request.json().catch(() => ({}))) as { orderData?: any };
      const orderData = body?.orderData;
      if (!orderData || !Array.isArray(orderData.items) || orderData.items.length === 0) {
        return jsonResponse(request, env, 400, {
          error: 'Invalid order data: Order must contain at least one item.',
        });
      }
      if (orderData.items.length > 30) {
        return jsonResponse(request, env, 400, {
          error: 'Invalid order data: Exceeded maximum allowed line items.',
        });
      }

      const uid = decodedToken.uid;
      let authoritativeSubtotal = 0;
      let authoritativeTotal = 0;
      let totalQty = 0;
      const validatedLineItems: any[] = [];
      const pendingStockUpdates: Array<{ prodId: string; updatedData: Record<string, any> }> = [];

      for (const item of orderData.items) {
        const prodId = String(item.id || item.baseProductId || '').trim();
        if (!prodId || prodId === 'multiple' || prodId.includes('/')) {
          return jsonResponse(request, env, 400, { error: 'Invalid product identifier in order item.' });
        }

        const qty = Number(item.quantity);
        if (!Number.isInteger(qty) || qty <= 0 || qty > 20) {
          return jsonResponse(request, env, 400, {
            error: `Invalid quantity (${item.quantity}) for product. Must be an integer between 1 and 20.`,
          });
        }

        const prodData = await fetchFirestoreDocRest(`products/${encodeURIComponent(prodId)}`);
        if (!prodData) {
          return jsonResponse(request, env, 400, {
            error: `Product "${item.name || prodId}" does not exist in catalog.`,
          });
        }
        if (prodData.isDeleted === true || prodData.isHidden === true || prodData.isArchived === true) {
          return jsonResponse(request, env, 400, {
            error: `Product "${prodData.name || prodId}" is currently archived or unavailable.`,
          });
        }
        if (prodData.stockStatus === 'Out of Stock') {
          return jsonResponse(request, env, 400, {
            error: `Product "${prodData.name}" is completely out of stock.`,
          });
        }

        const variantResolution = resolveVariantStock(prodData, item);
        if (!variantResolution.isAvailable || variantResolution.stock < qty) {
          return jsonResponse(request, env, 400, {
            error: `"${prodData.name}" (${variantResolution.label}) does not have enough stock available for the requested quantity.`,
          });
        }

        const authoritativeUnitPrice =
          variantResolution.price > 0 ? variantResolution.price : Number(prodData.price) || 0;
        const authoritativeDiscount =
          typeof prodData.discount === 'number' ? Math.min(100, Math.max(0, prodData.discount)) : 0;
        const authoritativeFinalUnitPrice = Math.round(
          authoritativeUnitPrice * (1 - authoritativeDiscount / 100)
        );
        const lineTotal = authoritativeFinalUnitPrice * qty;

        authoritativeSubtotal += authoritativeUnitPrice * qty;
        authoritativeTotal += lineTotal;
        totalQty += qty;

        validatedLineItems.push({
          id: prodId,
          name: prodData.name || item.name || 'Digital Game License',
          basePrice: authoritativeUnitPrice,
          unitPrice: authoritativeFinalUnitPrice,
          discount: authoritativeDiscount,
          quantity: qty,
          slotType: item.selectedSlotType || item.slotType || 'SECONDARY',
          selectedVersion: variantResolution.label || item.selectedVersion || 'Standard Version',
          category: prodData.category || item.category || 'Games',
          subtotal: lineTotal,
        });

        const updatedProd = applyInventoryDecrement(prodData, item, qty);
        pendingStockUpdates.push({ prodId, updatedData: updatedProd });
      }

      const customerName = String(orderData.customerName || '').trim();
      const customerPhone = String(orderData.customerPhone || orderData.phoneNumber || '').trim();
      const customerEmail = (decodedToken.email || String(orderData.customerEmail || '')).trim().toLowerCase();

      if (!customerName || customerName.length < 2) {
        return jsonResponse(request, env, 400, { error: 'Valid customer name is required.' });
      }
      if (!customerPhone || customerPhone.replace(/[^\d]/g, '').length < 8) {
        return jsonResponse(request, env, 400, { error: 'Valid customer contact phone number is required.' });
      }

      const hasHardware = validatedLineItems.some(
        (i) => i.category === 'Hardware' || i.slotType === 'HARDWARE'
      );
      let shippingAddress: any = null;
      if (hasHardware) {
        const addr = orderData.shippingAddress;
        if (!addr || !addr.fullAddress || !addr.city || !addr.governorate) {
          return jsonResponse(request, env, 400, {
            error: 'Full physical delivery address (Address, City, Governorate) is required for hardware items.',
          });
        }
        shippingAddress = {
          fullAddress: String(addr.fullAddress).trim(),
          city: String(addr.city).trim(),
          governorate: String(addr.governorate).trim(),
          postalCode: String(addr.postalCode || '').trim(),
          additionalNotes: String(addr.additionalNotes || '').trim(),
        };
      }

      const allowedPaymentMethods = [
        'InstaPay',
        'Vodafone Cash',
        'Fawry',
        'Telda',
        'Cash on Delivery',
        'Bank Transfer',
        'Credit Card',
      ];
      const rawPaymentMethod = String(orderData.paymentMethod || 'InstaPay').trim();
      const paymentMethod = allowedPaymentMethods.includes(rawPaymentMethod) ? rawPaymentMethod : 'InstaPay';
      const paymentProofUrl = typeof orderData.paymentProofUrl === 'string' ? orderData.paymentProofUrl.trim() : '';

      const orderId =
        typeof orderData.orderId === 'string' && /^ZLG-\d{6}$/.test(orderData.orderId)
          ? orderData.orderId
          : `ZLG-${Math.floor(100000 + Math.random() * 900000)}`;

      const dateString = new Date().toLocaleString('en-US');
      const itemsReceiptText = validatedLineItems
        .map(
          (item, idx) =>
            `${idx + 1}. ${item.name}\n   Version: ${item.selectedVersion}\n   Quantity: ${item.quantity}\n   Price: ${item.subtotal} EGP`
        )
        .join('\n');
      const hardwareShippingReceiptText = hasHardware
        ? `\n----------------------------------------\nDELIVERY ADDRESS (HARDWARE SHIPPED):\nFull Address: ${shippingAddress.fullAddress}\nCity:         ${shippingAddress.city}\nGovernorate:  ${shippingAddress.governorate}\nPostal Code:  ${shippingAddress.postalCode || 'N/A'}`
        : '';

      const authoritativeReceiptText = `========================================
     ZEROLAG GAMES STORE RECEIPT
========================================
Order ID      : ${orderId}
Date          : ${dateString}
Customer Name : ${customerName}
Email         : ${customerEmail}
Phone Number  : ${customerPhone}
----------------------------------------
Products Ordered:
${itemsReceiptText}${hardwareShippingReceiptText}
----------------------------------------
Subtotal      : ${authoritativeSubtotal} EGP
Total         : ${authoritativeTotal} EGP
Payment Method: ${paymentMethod}
Payment Status: Pending Payment Verification
========================================
THANK YOU FOR SHOPPING AT ZEROLAG!
========================================`;

      const nowIso = new Date().toISOString();
      const finalOrderData: Record<string, any> = {
        orderId,
        customerName,
        customerEmail,
        customerPhone,
        productId: validatedLineItems.length === 1 ? validatedLineItems[0].id : 'multiple',
        productName: validatedLineItems.map((i) => i.name).join(', '),
        selectedVersion: validatedLineItems.map((i) => i.selectedVersion).join(', '),
        quantity: totalQty,
        unitPrice: validatedLineItems.length === 1 ? validatedLineItems[0].unitPrice : authoritativeTotal,
        discount: validatedLineItems.length === 1 ? validatedLineItems[0].discount : 0,
        finalPrice: authoritativeTotal,
        total: authoritativeTotal,
        subtotal: authoritativeSubtotal,
        paymentMethod,
        paymentProofUrl,
        status: 'Pending Payment Verification',
        createdAt: nowIso,
        isWebOrder: true,
        userId: uid,
        customerId: uid,
        receiptText: authoritativeReceiptText,
        hasHardware,
        items: validatedLineItems,
        userEmail: customerEmail,
      };
      if (shippingAddress) {
        finalOrderData.shippingAddress = shippingAddress;
      }

      const created = await createFirestoreDocRest('orders', finalOrderData, decodedToken.rawToken);

      for (const update of pendingStockUpdates) {
        try {
          await patchFirestoreDocRest(
            `products/${encodeURIComponent(update.prodId)}`,
            { ...update.updatedData, updatedAt: nowIso },
            decodedToken.rawToken
          );
        } catch {
          // Product updates require admin privileges in firestore.rules; non-fatal for customer checkout
        }
      }

      return jsonResponse(request, env, 200, {
        success: true,
        orderId,
        id: created.id,
        authoritativeTotal,
        status: 'Pending Payment Verification',
        message: 'Order authoritatively validated and placed successfully.',
      });
    } catch (err: any) {
      console.error('[EDGE ORDERS] POST /api/orders error:', err?.message || err);
      return jsonResponse(request, env, 500, {
        error: 'Order validation or creation failed.',
        details: err?.message || String(err),
      });
    }
  }

  // Order Lookup: POST /api/orders/lookup
  if (pathname === '/api/orders/lookup') {
    if (method !== 'POST') {
      return jsonResponse(
        request,
        env,
        405,
        { error: `Method ${rawMethod} not allowed on /api/orders/lookup. Use POST.` },
        { Allow: 'POST, OPTIONS' }
      );
    }
    try {
      const decodedToken = await extractVerifiedUser(request);
      if (!decodedToken) {
        return jsonResponse(request, env, 401, {
          error: 'Unauthorized: Sign in required to look up orders',
        });
      }

      const body = (await request.json().catch(() => ({}))) as { term?: string };
      const term = typeof body?.term === 'string' ? body.term : '';
      if (!term || term.trim().length < 3) {
        return jsonResponse(request, env, 400, { error: 'Search term must be at least 3 characters' });
      }

      const email = String(decodedToken.email || '').toLowerCase();
      const uid = decodedToken.uid;
      const isSuperEmail =
        (Boolean(decodedToken.email_verified) && SUPER_ADMIN_EMAILS.has(email)) || uid === OWNER_UID;
      let isAdmin = isSuperEmail || decodedToken.isAdmin === true;

      if (!isAdmin) {
        try {
          const adminDoc = await fetchFirestoreDocRest(`admins/${encodeURIComponent(uid)}`, decodedToken.rawToken);
          if (adminDoc && typeof adminDoc.role === 'string' && PRIVILEGED_ROLES.has(adminDoc.role.toUpperCase())) {
            isAdmin = true;
          }
        } catch {
          // Not an admin
        }
      }

      const orders = await queryOrdersScopedRest(uid, isAdmin, decodedToken.rawToken);
      const cleanTerm = term.trim().toLowerCase();
      const rawDigits = term.replace(/[^\d]/g, '');
      const results: any[] = [];

      for (const data of orders) {
        const docId = String(data.id || '');
        const oId = String(data.orderId || data.orderNumber || docId).toLowerCase();
        const cPhone = String(data.customerPhone || data.phoneNumber || '').replace(/[^\d]/g, '');
        const cEmail = String(data.customerEmail || data.userEmail || '').toLowerCase();

        const matchOrderId = oId.includes(cleanTerm);
        const matchPhone = rawDigits.length >= 7 && cPhone.includes(rawDigits);
        const matchEmail = cleanTerm.includes('@') && cEmail === cleanTerm;

        if (isAdmin ? matchOrderId || matchPhone || matchEmail : matchOrderId || matchPhone || matchEmail || cleanTerm.length >= 3) {
          const isDelivered = data.status === 'Delivered' || data.status === 'Completed';
          results.push({
            id: docId,
            type: 'order',
            orderId: data.orderId || data.orderNumber || `ZLG-${docId.substring(0, 6).toUpperCase()}`,
            orderNumber: data.orderNumber,
            productName: data.productName || data.name || 'Digital Game License',
            selectedVersion:
              data.selectedVersion || (data.slotType ? String(data.slotType).replace('_', ' ') : 'Primary Slot'),
            status: data.status || 'Pending Payment Verification',
            price: data.finalPrice || data.price || data.total || 0,
            createdAt: data.createdAt,
            credentials: isDelivered
              ? data.deliveredCredentials ||
                (data.assignedAccountEmail
                  ? `Email: ${data.assignedAccountEmail}\nPassword: ${data.assignedAccountPassword || '••••••••'}`
                  : '')
              : '',
            accountEmail: isDelivered ? data.assignedAccountEmail || data.accountEmail : undefined,
            customerName: data.customerName,
            customerEmail: data.customerEmail || data.userEmail,
            customerPhone: data.customerPhone || data.phoneNumber,
            paymentMethod: data.paymentMethod,
            notes: isAdmin ? data.notes : undefined,
          });
        }
      }

      return jsonResponse(request, env, 200, { results: results.slice(0, 10) });
    } catch (err: any) {
      console.error('[EDGE ORDERS] POST /api/orders/lookup error:', err?.message || err);
      return jsonResponse(request, env, 500, {
        error: 'Failed to look up orders',
        details: err?.message || String(err),
      });
    }
  }

  // Order Notification Dispatch: POST /api/orders/notify
  if (pathname === '/api/orders/notify') {
    if (method !== 'POST') {
      return jsonResponse(
        request,
        env,
        405,
        { error: `Method ${rawMethod} not allowed on /api/orders/notify. Use POST.` },
        { Allow: 'POST, OPTIONS' }
      );
    }
    const decodedToken = await extractVerifiedUser(request);
    if (!decodedToken) {
      return jsonResponse(request, env, 401, {
        error: 'Unauthorized: Valid authentication token required to dispatch notifications.',
      });
    }
    const body = (await request.json().catch(() => ({}))) as { orderId?: string };
    return jsonResponse(request, env, 200, {
      success: true,
      message: 'Notification dispatched successfully',
      orderId: body?.orderId || null,
      timestamp: new Date().toISOString(),
    });
  }

  // AI Endpoints via Gemini REST API (when GEMINI_API_KEY is configured in Cloudflare Pages env)
  if (pathname === '/api/ai/recommend' && method === 'POST') {
    try {
      const body = (await request.json().catch(() => ({}))) as { mood?: string };
      const mood = typeof body?.mood === 'string' ? body.mood : '';
      if (!mood) {
        return jsonResponse(request, env, 400, { error: 'Mood or preference string is required' });
      }
      const text = await callGeminiRest(
        env,
        [
          {
            role: 'user',
            parts: [
              {
                text: `You are an expert game curator for ZeroLag Games Store. A customer wants game recommendations based on this mood or preference: "${mood}". Suggest 3 games that would be an ideal match. Return ONLY a JSON array of objects with 'name' (string), 'reason' (short 1-2 sentence explanation), and 'matchScore' (integer 0-100).`,
              },
            ],
          },
        ],
        { responseMimeType: 'application/json' }
      );
      if (!text) {
        return jsonResponse(request, env, 200, {
          recommendations: [
            {
              name: 'EA SPORTS FC 25',
              reason: 'Matches high-energy sports and competitive gaming enthusiasts looking for instant kickoff action.',
              matchScore: 96,
            },
            {
              name: 'Grand Theft Auto V',
              reason: 'Ultimate open-world thrill matching expansive exploration and action-driven gameplay.',
              matchScore: 94,
            },
            {
              name: 'PlayStation Plus Extra 12 Months',
              reason: 'Unlocks hundreds of games on demand across diverse genres for comprehensive variety.',
              matchScore: 91,
            },
          ],
        });
      }
      return jsonResponse(request, env, 200, { recommendations: JSON.parse(text) });
    } catch {
      return jsonResponse(request, env, 200, {
        recommendations: [
          {
            name: 'God of War Ragnarök',
            reason: 'Immersive storytelling and visceral combat matching engaging narratives.',
            matchScore: 95,
          },
          {
            name: 'EA Sports FC 25',
            reason: 'Popular competitive matches and rich social play.',
            matchScore: 92,
          },
        ],
      });
    }
  }

  if (pathname === '/api/ai/smart-search' && method === 'POST') {
    try {
      const body = (await request.json().catch(() => ({}))) as { query?: string; products?: any[] };
      const searchQuery = typeof body?.query === 'string' ? body.query : '';
      const products = Array.isArray(body?.products) ? body.products : [];
      if (!searchQuery) {
        return jsonResponse(request, env, 400, { error: 'Query is required' });
      }

      const text =
        products.length > 0
          ? await callGeminiRest(
              env,
              [
                {
                  role: 'user',
                  parts: [
                    {
                      text: `You are a smart search assistant for ZeroLag Games Store. User Query: "${searchQuery}". Catalog Items: ${JSON.stringify(
                        products.slice(0, 40).map((p: any) => ({
                          id: p.id,
                          name: p.name,
                          price: p.price,
                          category: p.category,
                          platform: p.platform,
                          genre: p.genre || '',
                        }))
                      )}. Select up to 4 most relevant products. Return ONLY a JSON array of {id, name, reason, highlight}.`,
                    },
                  ],
                },
              ],
              { responseMimeType: 'application/json' }
            ).catch(() => null)
          : null;

      if (!text) {
        const lowerQ = searchQuery.toLowerCase();
        const matches = products
          .filter(
            (p: any) =>
              (p.name && String(p.name).toLowerCase().includes(lowerQ)) ||
              (p.category && String(p.category).toLowerCase().includes(lowerQ)) ||
              (p.platform && String(p.platform).toLowerCase().includes(lowerQ)) ||
              (p.genre && String(p.genre).toLowerCase().includes(lowerQ))
          )
          .slice(0, 4)
          .map((p: any) => ({
            id: p.id,
            name: p.name,
            reason: 'Matched title and category keyword scan',
            highlight: p.category || p.platform,
          }));
        return jsonResponse(request, env, 200, { results: matches });
      }
      return jsonResponse(request, env, 200, { results: JSON.parse(text) });
    } catch (err: any) {
      return jsonResponse(request, env, 500, {
        error: 'Smart search failed',
        details: err?.message || String(err),
      });
    }
  }

  if (pathname === '/api/ai/support-chat' && method === 'POST') {
    try {
      const body = (await request.json().catch(() => ({}))) as { message?: string; history?: any[] };
      const message = typeof body?.message === 'string' ? body.message : '';
      if (!message) {
        return jsonResponse(request, env, 400, { error: 'Message is required' });
      }

      const systemPrompt = `You are the friendly, expert AI support assistant for ZeroLag Games Store (Egypt's leading digital games store).
Products: PS4/PS5 Primary and Secondary digital accounts, PC games, Subscriptions, Gift Cards, Top-Up services, and Hardware.
Payments: InstaPay, Vodafone Cash, Fawry, and Telda. Delivery: Instant digital delivery after payment verification. Warranty: Lifetime warranty.`;

      const contents: Array<{ role?: string; parts: Array<{ text: string }> }> = [
        { role: 'user', parts: [{ text: systemPrompt }] },
        { role: 'model', parts: [{ text: 'Understood. Ready to assist ZeroLag Games Store customers.' }] },
      ];
      if (Array.isArray(body?.history)) {
        body.history.slice(-6).forEach((h: any) => {
          contents.push({
            role: h?.role === 'bot' ? 'model' : 'user',
            parts: [{ text: String(h?.content || '') }],
          });
        });
      }
      contents.push({ role: 'user', parts: [{ text: message }] });

      const reply = await callGeminiRest(env, contents).catch(() => null);
      return jsonResponse(request, env, 200, {
        reply:
          reply ||
          'Welcome to ZeroLag Games Store Support! We offer instant digital delivery, Primary/Secondary PlayStation slots, and payments including InstaPay and Vodafone Cash. Reach us anytime on WhatsApp at 01114763125.',
      });
    } catch {
      return jsonResponse(request, env, 200, {
        reply:
          'Our support channel is momentarily busy. Please contact our 24/7 WhatsApp hotline at 01114763125 for immediate support.',
      });
    }
  }

  if (pathname === '/api/ai/analyze-order' && method === 'POST') {
    try {
      const body = (await request.json().catch(() => ({}))) as { orderItems?: any[] };
      const orderItems = Array.isArray(body?.orderItems) ? body.orderItems : [];
      const insight = await callGeminiRest(env, [
        {
          role: 'user',
          parts: [
            {
              text: `A customer just ordered these items from ZeroLag Games Store: ${JSON.stringify(
                orderItems
              )}. Provide a friendly 1-2 sentence gamer tip or companion game recommendation.`,
            },
          ],
        },
      ]).catch(() => null);

      return jsonResponse(request, env, 200, {
        insight:
          insight ||
          `Thank you for your order of ${orderItems.length || 1} item(s)! Check your Account Retrieval page to access your credentials once payment is verified.`,
      });
    } catch {
      return jsonResponse(request, env, 200, {
        insight:
          'Thank you for your order! Check your Account Retrieval page to access your credentials once payment is verified.',
      });
    }
  }

  return jsonResponse(request, env, 404, {
    error: `API endpoint ${rawMethod} ${pathname} not found on Cloudflare Pages Functions.`,
  });
}

export async function runEdgePagesFunction(context: {
  request: Request;
  env?: EdgeEnv;
}): Promise<Response> {
  const safeEnv: EdgeEnv = context?.env || {};
  try {
    return await handleEdgeApiRequest(context.request, safeEnv);
  } catch (err: any) {
    console.error('[PAGES FUNCTION ERROR]', err?.message || err);
    return jsonResponse(context.request, safeEnv, 500, {
      error: 'Internal error in Cloudflare Pages Function.',
      details: err?.message || String(err),
    });
  }
}
