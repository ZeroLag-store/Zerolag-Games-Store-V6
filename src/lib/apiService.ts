import { auth } from '../firebase';

/**
 * API Service for communicating with the Express backend.
 */
export const apiService = {
  /**
   * Check if the backend is healthy.
   */
  async checkHealth() {
    const response = await fetch('/api/health');
    return response.json();
  },

  /**
   * Fetch sanitized public storefront catalog (no numeric stock quantities exposed).
   */
  async getCatalogProducts(): Promise<any[]> {
    const response = await fetch('/api/catalog/products', {
      method: 'GET',
      cache: 'no-store'
    });
    if (!response.ok) {
      throw new Error('Failed to fetch catalog products');
    }
    const data = await response.json();
    return Array.isArray(data.products) ? data.products : [];
  },

  /**
   * Fetch a single sanitized public product by ID (no numeric stock quantities exposed).
   */
  async getCatalogProduct(productId: string): Promise<any | null> {
    const response = await fetch(`/api/catalog/products/${encodeURIComponent(productId)}`, {
      method: 'GET',
      cache: 'no-store'
    });
    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new Error('Failed to fetch product details');
    }
    const data = await response.json();
    return data.product || null;
  },

  /**
   * Get AI Game Recommendations based on user mood/preference.
   */
  async getRecommendations(mood: string) {
    const response = await fetch('/api/ai/recommend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mood }),
    });
    if (!response.ok) {
      throw new Error('AI recommendation service unavailable');
    }
    return response.json();
  },

  /**
   * Smart Semantic Search across products catalog.
   */
  async smartSearch(query: string, products: any[]) {
    const response = await fetch('/api/ai/smart-search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, products }),
    });
    if (!response.ok) {
      throw new Error('Smart search failed');
    }
    return response.json();
  },

  /**
   * AI Support Hub Chat message.
   */
  async sendSupportMessage(message: string, history: any[] = []) {
    const response = await fetch('/api/ai/support-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, history }),
    });
    if (!response.ok) {
      throw new Error('Support chat failed');
    }
    return response.json();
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
    const headers = await this.getAuthHeaders();
    const response = await fetch('/api/orders/notify', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to dispatch order notification');
    }
    return response.json();
  },

  /**
   * Process a secure order on the backend.
   */
  async processOrder(orderData: any) {
    const headers = await this.getAuthHeaders();
    const response = await fetch('/api/orders', {
      method: 'POST',
      headers,
      body: JSON.stringify({ orderData }),
    });
    
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || 'Failed to process order on backend');
    }
    
    return response.json();
  },

  /**
   * Securely look up customer orders and credentials from the backend without scraping database.
   */
  async lookupOrders(term: string) {
    const headers = await this.getAuthHeaders();
    const response = await fetch('/api/orders/lookup', {
      method: 'POST',
      headers,
      body: JSON.stringify({ term }),
    });
    
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || 'Failed to lookup orders');
    }
    
    return response.json();
  },

  /**
   * Get AI insights about an order.
   */
  async getAIInsights(orderItems: any[]) {
    const response = await fetch('/api/ai/analyze-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderItems }),
    });
    
    if (!response.ok) {
      throw new Error('AI analysis failed');
    }
    
    return response.json();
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
        'Authorization': `Bearer ${token}`
      };
    }
    return {
      'Content-Type': 'application/json'
    };
  },

  /**
   * List all users from backend
   */
  async listAdminUsers() {
    const headers = await this.getAuthHeaders();
    const response = await fetch('/api/admin/users/list', {
      method: 'GET',
      headers
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to fetch users list');
    }
    return response.json();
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
    const headers = await this.getAuthHeaders();
    const response = await fetch('/api/admin/customers/create', {
      method: 'POST',
      headers,
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to create customer account');
    }
    return response.json();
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
    const headers = await this.getAuthHeaders();
    const response = await fetch('/api/admin/users/create-admin', {
      method: 'POST',
      headers,
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to create administrator account');
    }
    return response.json();
  },

  /**
   * Enable or disable a user account
   */
  async toggleUserAccountStatus(uid: string, disabled: boolean) {
    const headers = await this.getAuthHeaders();
    const response = await fetch('/api/admin/users/toggle-status', {
      method: 'POST',
      headers,
      body: JSON.stringify({ uid, disabled })
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to update account status');
    }
    return response.json();
  },

  /**
   * Trigger password reset link for user
   */
  async triggerPasswordReset(email: string) {
    const headers = await this.getAuthHeaders();
    const response = await fetch('/api/admin/users/send-reset', {
      method: 'POST',
      headers,
      body: JSON.stringify({ email })
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to generate password reset');
    }
    return response.json();
  },

  /**
   * Update an administrator's role (Super Admin only)
   */
  async updateAdminRole(uid: string, role: string) {
    const headers = await this.getAuthHeaders();
    const response = await fetch('/api/admin/users/update-role', {
      method: 'POST',
      headers,
      body: JSON.stringify({ uid, role })
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to update user role');
    }
    return response.json();
  }
};
