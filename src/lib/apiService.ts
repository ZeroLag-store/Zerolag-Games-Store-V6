import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { auth, db } from '../firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import { sanitizeProductForPublicCatalog } from './productNormalizer';
import { ApiResponseError, getApiBaseUrl, parseJsonResponseSafe, resolveApiUrl } from './apiBase';

export type CatalogErrorCategory =
  | 'API_UNAVAILABLE'
  | 'PERMISSION_DENIED'
  | 'FIREBASE_UNAVAILABLE'
  | 'QUERY_INDEX_ERROR'
  | 'UNEXPECTED_ERROR';

export class CatalogLoadError extends Error {
  category: CatalogErrorCategory;
  code: string;
  userMessage: string;

  constructor(params: {
    category: CatalogErrorCategory;
    code: string;
    message: string;
    userMessage: string;
  }) {
    super(params.message);
    this.name = 'CatalogLoadError';
    this.category = params.category;
    this.code = params.code;
    this.userMessage = params.userMessage;
  }
}

export interface CatalogDiagnosticReport {
  timestamp: string;
  source: 'api' | 'firestore-fallback' | 'failed';
  apiBaseUrl: string;
  endpoint: string;
  firebaseInitialized: boolean;
  projectId: string;
  databaseId: string;
  collectionQueried: string;
  returnedDocCount: number;
  publishedCount: number;
  excludedCount: number;
  apiStatus?: number;
  apiErrorCode?: string;
  errorCategory?: CatalogErrorCategory;
  errorCode?: string;
  errorMessage?: string;
}

let lastCatalogDiagnostics: CatalogDiagnosticReport | null = null;
let inFlightCatalogPromise: Promise<any[]> | null = null;

export function getLastCatalogDiagnostics(): CatalogDiagnosticReport | null {
  return lastCatalogDiagnostics;
}

function recordCatalogDiagnostics(report: CatalogDiagnosticReport) {
  lastCatalogDiagnostics = report;
  if (report.source === 'failed') {
    console.error('[CATALOG DIAGNOSTICS]', report);
  } else if (report.source === 'firestore-fallback') {
    console.warn('[CATALOG DIAGNOSTICS]', report);
  } else {
    console.info('[CATALOG DIAGNOSTICS]', report);
  }
}

function classifyFirebaseCatalogError(err: any): CatalogLoadError {
  const code = String(err?.code || err?.name || 'unknown');
  const message = String(err?.message || err || 'Unknown catalog load error');
  const lower = `${code} ${message}`.toLowerCase();

  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return new CatalogLoadError({
      category: 'PERMISSION_DENIED',
      code,
      message,
      userMessage: 'Catalog access was denied by database security rules. Please contact support or try signing out and refreshing.',
    });
  }

  if (lower.includes('failed-precondition') || lower.includes('requires an index')) {
    return new CatalogLoadError({
      category: 'QUERY_INDEX_ERROR',
      code,
      message,
      userMessage: 'Catalog query configuration error encountered. Please refresh or contact store administration.',
    });
  }

  if (
    lower.includes('unavailable') ||
    lower.includes('offline') ||
    lower.includes('network') ||
    lower.includes('failed to fetch') ||
    lower.includes('timeout')
  ) {
    return new CatalogLoadError({
      category: 'FIREBASE_UNAVAILABLE',
      code,
      message,
      userMessage: 'Unable to reach the catalog database right now. Check your internet connection and retry.',
    });
  }

  return new CatalogLoadError({
    category: 'UNEXPECTED_ERROR',
    code,
    message,
    userMessage: 'An unexpected error occurred while loading products. Please try again.',
  });
}

function shouldFallbackToFirestore(err: unknown): { fallback: boolean; status?: number; code?: string } {
  if (err instanceof ApiResponseError) {
    const fallbackCodes = new Set([
      'STATIC_HOST_HTML_RESPONSE',
      'HTTP_404_NOT_FOUND',
      'HTTP_405_METHOD_NOT_ALLOWED',
      'HTTP_503_UNAVAILABLE',
      'HTTP_5XX',
      'INVALID_JSON',
    ]);
    return { fallback: fallbackCodes.has(err.code), status: err.status, code: err.code };
  }
  const msg = String((err as any)?.message || err || '').toLowerCase();
  if (msg.includes('failed to fetch') || msg.includes('network') || msg.includes('load failed')) {
    return { fallback: true, status: 0, code: 'NETWORK_ERROR' };
  }
  return { fallback: false };
}

function isCatalogProductVisible(raw: any): boolean {
  if (!raw || typeof raw !== 'object') return false;
  if (raw.isDeleted === true || raw.isHidden === true || raw.isArchived === true) return false;
  if (raw.isPublished === false || raw.published === false) return false;
  return true;
}

async function fetchCatalogFromFirestoreDirect(): Promise<{
  products: any[];
  totalDocs: number;
  excludedCount: number;
}> {
  const snap = await getDocs(collection(db, 'products'));
  const rawDocs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, any>) }));
  const visible = rawDocs.filter(isCatalogProductVisible);
  const sanitized = visible.map((item) => sanitizeProductForPublicCatalog(item));
  return {
    products: sanitized,
    totalDocs: rawDocs.length,
    excludedCount: rawDocs.length - visible.length,
  };
}

/**
 * API Service for communicating with the Express / Edge backend
 * with automatic Firestore public catalog fallback and safe diagnostics.
 */
export const apiService = {
  /**
   * Check if the backend is healthy.
   */
  async checkHealth() {
    const endpoint = resolveApiUrl('/api/health');
    const response = await fetch(endpoint, { method: 'GET', cache: 'no-store' });
    return parseJsonResponseSafe(response, endpoint, 'GET');
  },

  /**
   * Fetch sanitized public storefront catalog (no numeric stock quantities exposed).
   * Tries backend API first, and cleanly falls back to direct Firestore sanitized query
   * if deployed on static hosting where /api/* is unavailable or returns SPA HTML.
   */
  async getCatalogProducts(options?: { bypassDedup?: boolean }): Promise<any[]> {
    if (!options?.bypassDedup && inFlightCatalogPromise) {
      return inFlightCatalogPromise;
    }

    const endpoint = resolveApiUrl('/api/catalog/products');
    const apiBaseUrl = getApiBaseUrl() || '(same-origin)';

    const run = async (): Promise<any[]> => {
      let apiFailureInfo: { status?: number; code?: string; message?: string } | null = null;

      try {
        const response = await fetch(endpoint, {
          method: 'GET',
          cache: 'no-store',
        });
        const data = await parseJsonResponseSafe<{ products?: any[] }>(response, endpoint, 'GET');
        const list = Array.isArray(data.products) ? data.products : [];
        const inStockCount = list.filter((p) => p?.stockStatus !== 'Out of Stock' && p?.inStock !== false).length;

        recordCatalogDiagnostics({
          timestamp: new Date().toISOString(),
          source: 'api',
          apiBaseUrl,
          endpoint,
          firebaseInitialized: Boolean(db),
          projectId: firebaseConfig.projectId,
          databaseId: firebaseConfig.firestoreDatabaseId,
          collectionQueried: 'products',
          returnedDocCount: list.length,
          publishedCount: list.length,
          excludedCount: 0,
          apiStatus: response.status,
        });

        if (list.length === 0) {
          console.info('[CATALOG DIAGNOSTICS] Backend API returned 0 active products (inStockCount=' + inStockCount + ').');
        }
        return list;
      } catch (apiErr: any) {
        const fb = shouldFallbackToFirestore(apiErr);
        apiFailureInfo = {
          status: fb.status,
          code: fb.code || 'API_ERROR',
          message: apiErr?.message || String(apiErr),
        };
        if (!fb.fallback) {
          const classified = classifyFirebaseCatalogError(apiErr);
          recordCatalogDiagnostics({
            timestamp: new Date().toISOString(),
            source: 'failed',
            apiBaseUrl,
            endpoint,
            firebaseInitialized: Boolean(db),
            projectId: firebaseConfig.projectId,
            databaseId: firebaseConfig.firestoreDatabaseId,
            collectionQueried: 'products',
            returnedDocCount: 0,
            publishedCount: 0,
            excludedCount: 0,
            apiStatus: fb.status,
            apiErrorCode: fb.code,
            errorCategory: classified.category,
            errorCode: classified.code,
            errorMessage: classified.message,
          });
          throw classified;
        }
      }

      // Direct Firestore sanitized fallback (works even on static/CDN hosts)
      try {
        const direct = await fetchCatalogFromFirestoreDirect();
        recordCatalogDiagnostics({
          timestamp: new Date().toISOString(),
          source: 'firestore-fallback',
          apiBaseUrl,
          endpoint,
          firebaseInitialized: Boolean(db),
          projectId: firebaseConfig.projectId,
          databaseId: firebaseConfig.firestoreDatabaseId,
          collectionQueried: 'products',
          returnedDocCount: direct.totalDocs,
          publishedCount: direct.products.length,
          excludedCount: direct.excludedCount,
          apiStatus: apiFailureInfo?.status,
          apiErrorCode: apiFailureInfo?.code,
          errorMessage: apiFailureInfo?.message,
        });
        return direct.products;
      } catch (fsErr: any) {
        const classified = classifyFirebaseCatalogError(fsErr);
        recordCatalogDiagnostics({
          timestamp: new Date().toISOString(),
          source: 'failed',
          apiBaseUrl,
          endpoint,
          firebaseInitialized: Boolean(db),
          projectId: firebaseConfig.projectId,
          databaseId: firebaseConfig.firestoreDatabaseId,
          collectionQueried: 'products',
          returnedDocCount: 0,
          publishedCount: 0,
          excludedCount: 0,
          apiStatus: apiFailureInfo?.status,
          apiErrorCode: apiFailureInfo?.code,
          errorCategory: classified.category,
          errorCode: classified.code,
          errorMessage: classified.message,
        });
        throw classified;
      }
    };

    const promise = run().finally(() => {
      if (inFlightCatalogPromise === promise) {
        inFlightCatalogPromise = null;
      }
    });

    if (!options?.bypassDedup) {
      inFlightCatalogPromise = promise;
    }

    return promise;
  },

  /**
   * Fetch a single sanitized public product by ID (no numeric stock quantities exposed).
   * Falls back to direct Firestore document lookup + sanitizer if backend API is absent.
   */
  async getCatalogProduct(productId: string): Promise<any | null> {
    const cleanId = String(productId || '').trim();
    if (!cleanId) return null;

    const endpoint = resolveApiUrl(`/api/catalog/products/${encodeURIComponent(cleanId)}`);
    try {
      const response = await fetch(endpoint, {
        method: 'GET',
        cache: 'no-store',
      });
      if (response.status === 404) {
        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        // Genuine API JSON 404 means product does not exist; HTML 404 means static host without API
        if (contentType.includes('application/json')) {
          return null;
        }
      }
      const data = await parseJsonResponseSafe<{ product?: any }>(response, endpoint, 'GET');
      return data.product || null;
    } catch (apiErr: any) {
      const fb = shouldFallbackToFirestore(apiErr);
      if (!fb.fallback) {
        throw classifyFirebaseCatalogError(apiErr);
      }

      console.warn(
        `[CATALOG DIAGNOSTICS] Product API unavailable for ${cleanId} (${fb.code || apiErr?.message}); querying Firestore directly.`
      );
      try {
        const prodSnap = await getDoc(doc(db, 'products', cleanId));
        if (!prodSnap.exists()) {
          return null;
        }
        const raw = { id: prodSnap.id, ...(prodSnap.data() as Record<string, any>) };
        if (!isCatalogProductVisible(raw)) {
          return null;
        }
        return sanitizeProductForPublicCatalog(raw);
      } catch (fsErr: any) {
        throw classifyFirebaseCatalogError(fsErr);
      }
    }
  },

  /**
   * Get AI Game Recommendations based on user mood/preference.
   */
  async getRecommendations(mood: string) {
    const endpoint = resolveApiUrl('/api/ai/recommend');
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mood }),
    });
    return parseJsonResponseSafe(response, endpoint, 'POST');
  },

  /**
   * Smart Semantic Search across products catalog.
   */
  async smartSearch(query: string, products: any[]) {
    const endpoint = resolveApiUrl('/api/ai/smart-search');
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, products }),
    });
    return parseJsonResponseSafe(response, endpoint, 'POST');
  },

  /**
   * AI Support Hub Chat message.
   */
  async sendSupportMessage(message: string, history: any[] = []) {
    const endpoint = resolveApiUrl('/api/ai/support-chat');
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, history }),
    });
    return parseJsonResponseSafe(response, endpoint, 'POST');
  },

  /**
   * Dispatch Order Confirmation / Details Notification.
   */
  async sendOrderNotification(payload: {
    orderId: string;
    customerEmail?: string;
    customerPhone?: string;
    customerName?: string;
    items?: any[];
    total?: number;
    credentials?: string;
    status?: string;
  }) {
    const endpoint = resolveApiUrl('/api/orders/notify');
    const headers = await this.getAuthHeaders();
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    return parseJsonResponseSafe(response, endpoint, 'POST');
  },

  /**
   * Process a secure order on the backend.
   */
  async processOrder(orderData: any) {
    const endpoint = resolveApiUrl('/api/orders');
    const headers = await this.getAuthHeaders();
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ orderData }),
    });
    return parseJsonResponseSafe(response, endpoint, 'POST');
  },

  /**
   * Securely look up customer orders and credentials from the backend without scraping database.
   */
  async lookupOrders(term: string) {
    const endpoint = resolveApiUrl('/api/orders/lookup');
    const headers = await this.getAuthHeaders();
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ term }),
    });
    return parseJsonResponseSafe(response, endpoint, 'POST');
  },

  /**
   * Get AI insights about an order.
   */
  async getAIInsights(orderItems: any[]) {
    const endpoint = resolveApiUrl('/api/ai/analyze-order');
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderItems }),
    });
    return parseJsonResponseSafe(response, endpoint, 'POST');
  },

  // ==========================================
  // ADMIN AUTH & ACCOUNT MANAGEMENT CLIENT
  // ==========================================

  /**
   * Fetch auth token headers for privileged requests
   */
  async getAuthHeaders(): Promise<HeadersInit> {
    const currentUser = auth.currentUser;
    if (currentUser) {
      const token = await currentUser.getIdToken(true);
      return {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      };
    }
    return {
      'Content-Type': 'application/json',
    };
  },

  /**
   * List all users from backend
   */
  async listAdminUsers() {
    const endpoint = resolveApiUrl('/api/admin/users/list');
    const headers = await this.getAuthHeaders();
    const response = await fetch(endpoint, {
      method: 'GET',
      headers,
    });
    return parseJsonResponseSafe(response, endpoint, 'GET');
  },

  /**
   * Admin create a customer account without signing out the admin
   */
  async createCustomerAccount(data: {
    email: string;
    fullName: string;
    phoneNumber?: string;
    temporaryPassword?: string;
    sendInviteEmail?: boolean;
  }) {
    const endpoint = resolveApiUrl('/api/admin/customers/create');
    const headers = await this.getAuthHeaders();
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(data),
    });
    return parseJsonResponseSafe(response, endpoint, 'POST');
  },

  /**
   * Admin create staff / admin user (Super Admin only)
   */
  async createAdminUser(data: {
    email: string;
    fullName: string;
    role: string;
    temporaryPassword?: string;
    phoneNumber?: string;
  }) {
    const endpoint = resolveApiUrl('/api/admin/users/create-admin');
    const headers = await this.getAuthHeaders();
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(data),
    });
    return parseJsonResponseSafe(response, endpoint, 'POST');
  },

  /**
   * Enable or disable a user account
   */
  async toggleUserAccountStatus(uid: string, disabled: boolean) {
    const endpoint = resolveApiUrl('/api/admin/users/toggle-status');
    const headers = await this.getAuthHeaders();
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ uid, disabled }),
    });
    return parseJsonResponseSafe(response, endpoint, 'POST');
  },

  /**
   * Trigger password reset link for user
   */
  async triggerPasswordReset(email: string) {
    const endpoint = resolveApiUrl('/api/admin/users/send-reset');
    const headers = await this.getAuthHeaders();
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email }),
    });
    return parseJsonResponseSafe(response, endpoint, 'POST');
  },

  /**
   * Update an administrator's role (Super Admin only)
   */
  async updateAdminRole(uid: string, role: string) {
    const endpoint = resolveApiUrl('/api/admin/users/update-role');
    const headers = await this.getAuthHeaders();
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ uid, role }),
    });
    return parseJsonResponseSafe(response, endpoint, 'POST');
  },
};
