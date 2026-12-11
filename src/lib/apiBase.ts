/**
 * Shared API URL resolution and safe JSON response parsing utilities.
 * Supports same-origin full-stack deployments (Node Express, Cloudflare Pages Functions,
 * Vercel API Routes) as well as split-origin deployments via VITE_API_BASE_URL.
 */

export type ApiErrorCode =
  | 'STATIC_HOST_HTML_RESPONSE'
  | 'HTTP_405_METHOD_NOT_ALLOWED'
  | 'HTTP_404_NOT_FOUND'
  | 'HTTP_401_UNAUTHORIZED'
  | 'HTTP_403_FORBIDDEN'
  | 'HTTP_400_BAD_REQUEST'
  | 'HTTP_503_UNAVAILABLE'
  | 'HTTP_5XX'
  | 'NETWORK_ERROR'
  | 'INVALID_JSON';

export class ApiResponseError extends Error {
  status: number;
  code: ApiErrorCode;
  endpoint: string;
  method: string;
  reachedServer: boolean;
  contentType: string;

  constructor(params: {
    message: string;
    status: number;
    code: ApiErrorCode;
    endpoint: string;
    method: string;
    reachedServer: boolean;
    contentType?: string;
  }) {
    super(params.message);
    this.name = 'ApiResponseError';
    this.status = params.status;
    this.code = params.code;
    this.endpoint = params.endpoint;
    this.method = params.method;
    this.reachedServer = params.reachedServer;
    this.contentType = params.contentType || '';
  }
}

export function getApiBaseUrl(): string {
  const raw =
    typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_API_BASE_URL
      ? String((import.meta as any).env.VITE_API_BASE_URL)
      : '';
  return raw.trim().replace(/\/+$/, '');
}

export function resolveApiUrl(apiPath: string): string {
  const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const base = getApiBaseUrl();
  if (!base) {
    return normalizedPath;
  }
  if (base.endsWith('/api') && (normalizedPath === '/api' || normalizedPath.startsWith('/api/'))) {
    return `${base}${normalizedPath.slice(4)}` || '/api';
  }
  return `${base}${normalizedPath}`;
}

export async function parseJsonResponseSafe<T = any>(
  response: Response,
  endpoint: string,
  method: string
): Promise<T> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const isZeroLagApi = response.headers.get('x-zerolag-api') === '1';
  const rawText = await response.text().catch(() => '');
  const trimmed = rawText.trim();

  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html');

  if (looksLikeHtml) {
    const statusCode: ApiErrorCode =
      response.status === 405
        ? 'HTTP_405_METHOD_NOT_ALLOWED'
        : 'STATIC_HOST_HTML_RESPONSE';
    throw new ApiResponseError({
      message: `API endpoint ${method} ${endpoint} returned HTML instead of JSON (HTTP ${response.status}). The frontend static host is serving index.html because backend /api routes are not active on this origin.`,
      status: response.status,
      code: statusCode,
      endpoint,
      method,
      reachedServer: false,
      contentType,
    });
  }

  let parsed: any = null;
  if (trimmed) {
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      if (!response.ok && response.status === 405) {
        throw new ApiResponseError({
          message: `HTTP 405 Method Not Allowed from ${method} ${endpoint}. Static hosting or CDN proxy rejected the ${method} request before reaching the backend API.`,
          status: 405,
          code: 'HTTP_405_METHOD_NOT_ALLOWED',
          endpoint,
          method,
          reachedServer: isZeroLagApi,
          contentType,
        });
      }
      throw new ApiResponseError({
        message: `Invalid non-JSON response from ${method} ${endpoint} (HTTP ${response.status}).`,
        status: response.status,
        code: 'INVALID_JSON',
        endpoint,
        method,
        reachedServer: isZeroLagApi,
        contentType,
      });
    }
  }

  if (!response.ok) {
    const serverMsg =
      (parsed && typeof parsed.error === 'string' && parsed.error) ||
      (parsed && typeof parsed.message === 'string' && parsed.message) ||
      `Request failed with HTTP ${response.status}`;

    let code: ApiErrorCode = 'HTTP_5XX';
    if (response.status === 405) code = 'HTTP_405_METHOD_NOT_ALLOWED';
    else if (response.status === 404) code = 'HTTP_404_NOT_FOUND';
    else if (response.status === 401) code = 'HTTP_401_UNAUTHORIZED';
    else if (response.status === 403) code = 'HTTP_403_FORBIDDEN';
    else if (response.status === 400) code = 'HTTP_400_BAD_REQUEST';
    else if (response.status === 503) code = 'HTTP_503_UNAVAILABLE';

    throw new ApiResponseError({
      message: serverMsg,
      status: response.status,
      code,
      endpoint,
      method,
      reachedServer: isZeroLagApi || Boolean(parsed && (parsed.error || parsed.message)),
      contentType,
    });
  }

  return (parsed ?? {}) as T;
}
