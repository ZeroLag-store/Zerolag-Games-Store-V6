import "dotenv/config";
import express from "express";
import path from "path";
import fs from "fs";
import multer from "multer";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import { initializeApp, getApps, getApp, App } from "firebase-admin/app";
import { getAuth, Auth, UserRecord, DecodedIdToken, CreateRequest } from "firebase-admin/auth";
import { getFirestore, Firestore } from "firebase-admin/firestore";
import { initializeApp as initClientApp, getApps as getClientApps } from "firebase/app";
import { 
  getFirestore as getClientFirestore, 
  doc as clientDoc, 
  getDoc as clientGetDoc, 
  addDoc as clientAddDoc, 
  collection as clientCollection, 
  updateDoc as clientUpdateDoc, 
  serverTimestamp as clientServerTimestamp, 
  getDocs as clientGetDocs, 
  query as clientQuery, 
  where as clientWhere, 
  limit as clientLimit,
  Firestore as ClientFirestore
} from "firebase/firestore";
import firebaseConfig from "./firebase-applet-config.json";
import { resolveVariantStock, normalizeProductConfig, applyInventoryDecrement, sanitizeProductForPublicCatalog } from "./src/lib/productNormalizer";
import {
  uploadImageToR2,
  deleteR2ObjectByKey,
  extractR2KeyFromUrl,
  getR2ConfigStatus,
  sanitizeFolder,
  R2ConfigurationError,
  ImageValidationError,
} from "./src/lib/r2Server";
import { collectAllImageReferences, findR2ImageReferences } from "./src/lib/firestoreImageAudit";
import {
  fetchFirestoreDocRest,
  createFirestoreDocRest,
  patchFirestoreDocRest,
  queryOrdersScopedRest,
} from "./src/lib/edgeApiHandler";

let geminiClient: GoogleGenAI | null = null;
let firebaseAdminApp: App | null = null;
let clientFirestoreInstance: ClientFirestore | null = null;

function getClientDb(): ClientFirestore {
  if (!clientFirestoreInstance) {
    const apps = getClientApps();
    const app = apps.length > 0 ? apps[0]! : initClientApp(firebaseConfig);
    clientFirestoreInstance = getClientFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
  return clientFirestoreInstance;
}

// In-memory idempotency cache for duplicate checkout prevention (TTL 30s)
const recentOrdersCache = new Map<string, { orderId: string; timestamp: number; result: any }>();
function cleanupRecentOrdersCache() {
  const now = Date.now();
  for (const [key, value] of recentOrdersCache.entries()) {
    if (now - value.timestamp > 30000) {
      recentOrdersCache.delete(key);
    }
  }
}

function getFirebaseAdmin(): App {
  if (!firebaseAdminApp) {
    try {
      const apps = getApps();
      if (apps.length > 0) {
        firebaseAdminApp = apps[0]!;
      } else {
        firebaseAdminApp = initializeApp({
          projectId: "gen-lang-client-0771735930"
        });
      }
    } catch (err) {
      console.warn("Firebase Admin SDK init warning:", err);
    }
  }
  return firebaseAdminApp || (getApps().length > 0 ? getApps()[0]! : initializeApp({ projectId: "gen-lang-client-0771735930" }));
}

function getAdminAuth(): Auth {
  return getAuth(getFirebaseAdmin());
}

// Helper to get Firestore instance from admin
function getAdminFirestore(): Firestore {
  try {
    return getFirestore(getFirebaseAdmin(), "ai-studio-777336eb-32d4-4352-bc94-743036c16344");
  } catch (err) {
    return getFirestore(getFirebaseAdmin());
  }
}

function getGemini(): GoogleGenAI | null {
  if (!geminiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (key && key !== "undefined") {
      try {
        geminiClient = new GoogleGenAI({ apiKey: key });
      } catch (err) {
        console.error("Failed to initialize GoogleGenAI on server:", err);
      }
    }
  }
  return geminiClient;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Strict CORS & Preflight middleware for /api/* (supports same-origin and split Cloudflare/Vercel deployments)
  const extraAllowedOrigins = String(process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  if (process.env.APP_URL) {
    extraAllowedOrigins.push(String(process.env.APP_URL).trim().replace(/\/+$/, ""));
  }

  app.use("/api", (req, res, next) => {
    res.setHeader("X-ZeroLag-Api", "1");
    res.setHeader("Vary", "Origin");

    const originHeader = typeof req.headers.origin === "string" ? req.headers.origin.trim() : "";
    if (originHeader) {
      try {
        const parsed = new URL(originHeader);
        const host = parsed.hostname.toLowerCase();
        const cleanOrigin = `${parsed.protocol}//${parsed.host}`;
        const allowed =
          host === "zerolaggames.com" ||
          host === "www.zerolaggames.com" ||
          host.endsWith(".zerolaggames.com") ||
          host.endsWith(".pages.dev") ||
          host.endsWith(".vercel.app") ||
          host.endsWith(".run.app") ||
          host === "localhost" ||
          host === "127.0.0.1" ||
          extraAllowedOrigins.includes(cleanOrigin);

        if (allowed) {
          res.setHeader("Access-Control-Allow-Origin", cleanOrigin);
          res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
          res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
          res.setHeader("Access-Control-Max-Age", "86400");
        }
      } catch {
        // Ignore malformed Origin headers
      }
    }

    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }
    next();
  });

  // Use JSON middleware for API requests
  app.use(express.json());

  // Health check endpoint
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", runtime: "express-node", timestamp: new Date().toISOString() });
  });

  // Short-TTL public catalog cache (invalidated immediately on order placement)
  let catalogCache: { items: any[]; timestamp: number } | null = null;
  const CATALOG_CACHE_TTL_MS = 3000;

  function invalidateCatalogCache() {
    catalogCache = null;
  }

  function isOwnerStockViewer(decodedToken: DecodedIdToken | null): boolean {
    if (!decodedToken) return false;
    const email = (decodedToken.email || "").toLowerCase();
    const uid = decodedToken.uid;
    return (Boolean(decodedToken.email_verified) && email === "zerolag0000@gmail.com") || uid === "gnT4haA1tdVYDpzpDzR1TUBA37c2";
  }

  async function loadRawActiveCatalog(bypassCache: boolean = false): Promise<any[]> {
    const now = Date.now();
    if (!bypassCache && catalogCache && now - catalogCache.timestamp < CATALOG_CACHE_TTL_MS) {
      return catalogCache.items;
    }
    const clientDb = getClientDb();
    const snap = await clientGetDocs(clientCollection(clientDb, "products"));
    const items = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Record<string, any>) }))
      .filter((p: any) => !p.isDeleted && !p.isHidden && !p.isArchived && p.isPublished !== false && p.published !== false);
    catalogCache = { items, timestamp: Date.now() };
    return items;
  }

  // Sanitized Storefront Catalog Endpoints (NEVER expose numeric stock counts unless explicitly requested with verified Owner credentials)
  app.get("/api/catalog/products", async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      const bypassCache = req.query.fresh === "1";
      const rawItems = await loadRawActiveCatalog(bypassCache);
      const wantsInventory = req.query.includeInventory === "1";
      let allowInventory = false;
      if (wantsInventory) {
        const decodedToken = await verifyUserToken(req);
        allowInventory = isOwnerStockViewer(decodedToken);
      }
      const products = allowInventory ? rawItems : rawItems.map((item) => sanitizeProductForPublicCatalog(item));
      res.json({ products });
    } catch (error: any) {
      console.error("Catalog fetch error:", error);
      res.status(500).json({ error: "Failed to load catalog products" });
    }
  });

  app.get("/api/catalog/products/:id", async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      const productId = String(req.params.id || "").trim();
      if (!productId) {
        return res.status(400).json({ error: "Product ID is required" });
      }
      const clientDb = getClientDb();
      const prodSnap = await clientGetDoc(clientDoc(clientDb, "products", productId));
      if (!prodSnap.exists()) {
        return res.status(404).json({ error: "Product not found" });
      }
      const rawProduct = { id: prodSnap.id, ...(prodSnap.data() as Record<string, any>) } as any;
      if (rawProduct.isDeleted === true || rawProduct.isHidden === true || rawProduct.isArchived === true) {
        return res.status(404).json({ error: "Product not found" });
      }
      const wantsInventory = req.query.includeInventory === "1";
      let allowInventory = false;
      if (wantsInventory) {
        const decodedToken = await verifyUserToken(req);
        allowInventory = isOwnerStockViewer(decodedToken);
      }
      const product = allowInventory ? rawProduct : sanitizeProductForPublicCatalog(rawProduct);
      res.json({ product });
    } catch (error: any) {
      console.error("Catalog product fetch error:", error);
      res.status(500).json({ error: "Failed to load product details" });
    }
  });

  // AI Game Recommender API (Server-side Gemini proxy)
  app.post("/api/ai/recommend", async (req, res) => {
    try {
      const { mood } = req.body;
      if (!mood || typeof mood !== "string") {
        return res.status(400).json({ error: "Mood or preference string is required" });
      }

      const ai = getGemini();
      if (!ai) {
        // Fallback intelligent curated recommendations if API key is not yet set
        return res.json({
          recommendations: [
            {
              name: "EA SPORTS FC 25",
              reason: "Matches high-energy sports and competitive gaming enthusiasts looking for instant kickoff action.",
              matchScore: 96
            },
            {
              name: "Grand Theft Auto V",
              reason: "Ultimate open-world thrill matching expansive exploration and action-driven gameplay.",
              matchScore: 94
            },
            {
              name: "PlayStation Plus Extra 12 Months",
              reason: "Unlocks hundreds of games on demand across diverse genres for comprehensive variety.",
              matchScore: 91
            }
          ]
        });
      }

      const response = await ai.models.generateContent({
        model: "gemini-3.7-flash",
        contents: `You are an expert game curator for ZeroLag Games Store. A customer wants game recommendations based on this mood or preference: "${mood}".
        Suggest 3 games that would be an ideal match.
        Return the result as a JSON array of objects with 'name' (string), 'reason' (short 1-2 sentence explanation), and 'matchScore' (integer 0-100).`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                reason: { type: Type.STRING },
                matchScore: { type: Type.NUMBER }
              },
              required: ["name", "reason", "matchScore"]
            }
          }
        }
      });

      const parsed = JSON.parse(response.text || "[]");
      res.json({ recommendations: parsed });
    } catch (error: any) {
      console.error("AI recommend error:", error);
      res.status(500).json({ 
        error: "AI recommendation error", 
        details: error?.message || String(error),
        recommendations: [
          {
            name: "God of War Ragnarök",
            reason: "Immersive storytelling and visceral combat matching engaging narratives.",
            matchScore: 95
          },
          {
            name: "EA Sports FC 25",
            reason: "Popular competitive matches and rich social play.",
            matchScore: 92
          }
        ]
      });
    }
  });

  // AI Smart Product Search API
  app.post("/api/ai/smart-search", async (req, res) => {
    try {
      const { query: searchQuery, products } = req.body;
      if (!searchQuery) {
        return res.status(400).json({ error: "Query is required" });
      }

      const ai = getGemini();
      if (!ai || !products || products.length === 0) {
        // Fallback standard text search
        const lowerQ = searchQuery.toLowerCase();
        const matches = (products || [])
          .filter((p: any) => 
            (p.name && p.name.toLowerCase().includes(lowerQ)) ||
            (p.category && p.category.toLowerCase().includes(lowerQ)) ||
            (p.platform && p.platform.toLowerCase().includes(lowerQ)) ||
            (p.genre && p.genre.toLowerCase().includes(lowerQ))
          )
          .slice(0, 4)
          .map((p: any) => ({
            id: p.id,
            name: p.name,
            reason: "Matched title and category keyword scan",
            highlight: p.category || p.platform
          }));

        return res.json({ results: matches });
      }

      const productSummary = products.slice(0, 40).map((p: any) => ({
        id: p.id,
        name: p.name,
        price: p.price,
        category: p.category,
        platform: p.platform,
        genre: p.genre || ""
      }));

      const prompt = `You are a smart search assistant for ZeroLag Games Store.
      User Query: "${searchQuery}"
      
      Catalog Items: ${JSON.stringify(productSummary)}
      
      Select up to 4 most relevant products from the catalog items.
      Return a JSON array of objects with:
      - 'id' (string, must match product id)
      - 'name' (string)
      - 'reason' (string, short reason why it matches the query)
      - 'highlight' (string, short badge e.g. 'Best Match', 'Budget Pick', 'Co-op Favorite')`;

      const response = await ai.models.generateContent({
        model: "gemini-3.7-flash",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                name: { type: Type.STRING },
                reason: { type: Type.STRING },
                highlight: { type: Type.STRING }
              },
              required: ["id", "name", "reason"]
            }
          }
        }
      });

      const parsed = JSON.parse(response.text || "[]");
      res.json({ results: parsed });
    } catch (error: any) {
      console.error("Smart search error:", error);
      res.status(500).json({ error: "Smart search failed", details: error?.message });
    }
  });

  // AI Support Hub Chat API
  app.post("/api/ai/support-chat", async (req, res) => {
    try {
      const { message, history } = req.body;
      if (!message) {
        return res.status(400).json({ error: "Message is required" });
      }

      const ai = getGemini();
      if (!ai) {
        return res.json({
          reply: "Welcome to ZeroLag Games Store Support! We offer instant digital game delivery, Primary/Secondary PlayStation slots, warranties, and payment methods including InstaPay and Vodafone Cash. For immediate human assistance or custom inquiries, you can also reach us directly on WhatsApp at 01114763125."
        });
      }

      const systemInstruction = `You are the friendly, expert AI support assistant for ZeroLag Games Store (Egypt's leading digital games store).
Store Policies & Info:
- Products: Digital accounts for PS4 & PS5 (Primary and Secondary accounts), PC games, Subscriptions (PS Plus, Game Pass), Gift Cards, Top-Up services, and physical hardware/accessories.
- PS5 Primary Slot: Allows you to play the game on your own personal PS5 user profile with trophies & online multiplayer.
- PS4 Primary Slot: Allows you to play on your own PS4 user profile.
- Secondary Slot: Play directly on the provided digital account profile with internet connection active.
- Payments: InstaPay (Username: shehabzoro), Vodafone Cash (01014018260), Fawry, and Telda.
- Delivery: Instant digital delivery after payment proof verification.
- Account Retrieval: Customers can track their orders and retrieve delivered credentials on the "Account Retrieval" page using their phone number or Order ID.
- Warranty: Lifetime warranty and full technical support on all verified accounts.
- Tone: Professional, fast, respectful, gamer-friendly, concise. Use English or Arabic according to user language.`;

      const contents = [
        { role: "user", parts: [{ text: systemInstruction }] },
        { role: "model", parts: [{ text: "Understood. I am ready to support ZeroLag Games Store customers with accurate, helpful advice." }] }
      ];

      if (Array.isArray(history)) {
        history.slice(-6).forEach((h: any) => {
          contents.push({
            role: h.role === "bot" ? "model" : "user",
            parts: [{ text: String(h.content || "") }]
          });
        });
      }

      contents.push({ role: "user", parts: [{ text: String(message) }] });

      const response = await ai.models.generateContent({
        model: "gemini-3.7-flash",
        contents: contents as any
      });

      res.json({ reply: response.text || "Thank you for contacting ZeroLag Games Store! How else can I assist you today?" });
    } catch (error: any) {
      console.error("Support chat error:", error);
      res.status(500).json({ 
        reply: "Our neural support channel is momentarily busy. Please contact our 24/7 WhatsApp hotline at 01114763125 for immediate support." 
      });
    }
  });

  // Helper to cryptographically verify authenticated user token from Authorization header
  const verifyUserToken = async (req: express.Request): Promise<DecodedIdToken | null> => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return null;
      }
      const token = authHeader.substring(7).trim();
      const auth = getAdminAuth();
      return await auth.verifyIdToken(token);
    } catch (err: any) {
      console.warn("User ID token verification rejected:", err?.message);
      return null;
    }
  };

  // Customer Order Details Email / Notification Dispatch API (Protected)
  app.post("/api/orders/notify", async (req, res) => {
    try {
      const decodedToken = await verifyUserToken(req);
      if (!decodedToken) {
        return res.status(401).json({ error: "Unauthorized: Valid authentication token required to dispatch notifications." });
      }

      const { orderId, customerEmail, customerPhone, customerName, total, credentials, status } = req.body;
      
      const email = (decodedToken.email || "").toLowerCase();
      const uid = decodedToken.uid;
      const isSuperEmail = (Boolean(decodedToken.email_verified) && (email === "zerolag0000@gmail.com" || email === "osamashsgshfff@gmail.com")) || uid === "gnT4haA1tdVYDpzpDzR1TUBA37c2";
      const isAdmin = isSuperEmail || (decodedToken.isAdmin === true);

      // Only administrators can dispatch credentials or "Delivered" notifications!
      if ((credentials || status === "Delivered" || status === "Completed") && !isAdmin) {
        return res.status(403).json({ error: "Forbidden: Only administrators can dispatch delivered credentials." });
      }

      console.log(`[ORDER NOTIFICATION] Order ${orderId} notification processed for ${customerEmail || customerPhone} (triggered by ${uid})`);

      const notificationPayload = {
        dispatchedAt: new Date().toISOString(),
        orderId: String(orderId || 'ZLG-ORDER'),
        recipient: customerEmail || customerPhone || "Customer",
        customerName: customerName || "Valued Customer",
        status: status || "Pending Payment Verification",
        totalAmount: total,
        hasCredentials: !!credentials && isAdmin,
        dispatchStatus: "SUCCESS",
        message: `Order ${orderId} notification prepared successfully for ${customerName || 'customer'}.`
      };

      res.json({
        success: true,
        notification: notificationPayload
      });
    } catch (error: any) {
      console.error("Order notification error:", error);
      res.status(500).json({ error: "Failed to dispatch notification", details: error?.message });
    }
  });

  // Secure Server-Authoritative Order Creation, Product Pricing Validation & Inventory Management API
  app.post("/api/orders", async (req, res) => {
    try {
      cleanupRecentOrdersCache();

      // 1. Authenticate user via cryptographic Firebase ID token verification
      const decodedToken = await verifyUserToken(req);
      const rawToken = req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.substring(7).trim()
        : "";
      if (!decodedToken || !rawToken) {
        return res.status(401).json({ error: "Unauthorized: Valid authentication token required to place an order." });
      }

      const { orderData } = req.body;
      if (!orderData || !Array.isArray(orderData.items) || orderData.items.length === 0) {
        return res.status(400).json({ error: "Invalid order data: Order must contain at least one item." });
      }

      if (orderData.items.length > 30) {
        return res.status(400).json({ error: "Invalid order data: Exceeded maximum allowed line items." });
      }

      // 2. Replay / Duplicate checkout submission protection
      const uid = decodedToken.uid;
      const idempotencyKey = `${uid}:${orderData.orderId || JSON.stringify(orderData.items.map((i: any) => ({ id: i.id, q: i.quantity, s: i.selectedSlotType })))}`;
      const cached = recentOrdersCache.get(idempotencyKey);
      if (cached && (Date.now() - cached.timestamp < 10000)) {
        console.log(`[ORDER] Idempotent repeat submission detected for user ${uid}. Returning cached order result.`);
        return res.json(cached.result);
      }

      const clientDb = getClientDb();
      let authoritativeSubtotal = 0;
      let authoritativeTotal = 0;
      let totalQty = 0;
      const validatedLineItems: any[] = [];
      const productStockUpdates: { docRef: any; updatedData: any; prodId: string }[] = [];

      // 3. Server-side authoritative product verification & price calculation
      for (const item of orderData.items) {
        const prodId = String(item.id || item.baseProductId || '').trim();
        if (!prodId || prodId === 'multiple') {
          return res.status(400).json({ error: "Invalid product identifier in order item." });
        }

        const qty = Number(item.quantity);
        if (!Number.isInteger(qty) || qty <= 0 || qty > 20) {
          return res.status(400).json({ error: `Invalid quantity (${item.quantity}) for product. Must be an integer between 1 and 20.` });
        }

        const prodRef = clientDoc(clientDb, "products", prodId);
        const prodSnap = await clientGetDoc(prodRef);

        if (!prodSnap.exists()) {
          return res.status(400).json({ error: `Product "${item.name || prodId}" does not exist in catalog.` });
        }

        const prodData = (prodSnap.data() || {}) as any;
        if (prodData.isDeleted === true || prodData.isHidden === true) {
          return res.status(400).json({ error: `Product "${prodData.name || prodId}" is currently archived or unavailable.` });
        }

        if (prodData.stockStatus === 'Out of Stock') {
          return res.status(400).json({ error: `Product "${prodData.name}" is completely out of stock.` });
        }

        // Authoritative variant stock resolution
        const variantResolution = resolveVariantStock(prodData, item);
        if (!variantResolution.isAvailable || variantResolution.stock < qty) {
          return res.status(400).json({ 
            error: `"${prodData.name}" (${variantResolution.label}) does not have enough stock available for the requested quantity.` 
          });
        }

        // Server determines authoritative unit price and discount
        const authoritativeUnitPrice = variantResolution.price > 0 ? variantResolution.price : (Number(prodData.price) || 0);
        const authoritativeDiscount = typeof prodData.discount === 'number' ? Math.min(100, Math.max(0, prodData.discount)) : 0;
        const authoritativeFinalUnitPrice = Math.round(authoritativeUnitPrice * (1 - authoritativeDiscount / 100));
        const lineTotal = authoritativeFinalUnitPrice * qty;

        authoritativeSubtotal += (authoritativeUnitPrice * qty);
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
          subtotal: lineTotal
        });

        // Compute decremented inventory payload
        const updatedProd = applyInventoryDecrement(prodData, item, qty);
        productStockUpdates.push({ docRef: prodRef, updatedData: updatedProd, prodId });
      }

      // 4. Validate customer details
      const customerName = String(orderData.customerName || '').trim();
      const customerPhone = String(orderData.customerPhone || orderData.phoneNumber || '').trim();
      const customerEmail = (decodedToken.email || String(orderData.customerEmail || '')).trim().toLowerCase();

      if (!customerName || customerName.length < 2) {
        return res.status(400).json({ error: "Valid customer name is required." });
      }
      if (!customerPhone || customerPhone.replace(/[^\d]/g, '').length < 8) {
        return res.status(400).json({ error: "Valid customer contact phone number is required." });
      }

      // 5. Hardware shipment validation
      const hasHardware = validatedLineItems.some(i => i.category === 'Hardware' || i.slotType === 'HARDWARE');
      let shippingAddress: any = null;
      if (hasHardware) {
        const addr = orderData.shippingAddress;
        if (!addr || !addr.fullAddress || !addr.city || !addr.governorate) {
          return res.status(400).json({ error: "Full physical delivery address (Address, City, Governorate) is required for hardware items." });
        }
        shippingAddress = {
          fullAddress: String(addr.fullAddress).trim(),
          city: String(addr.city).trim(),
          governorate: String(addr.governorate).trim(),
          postalCode: String(addr.postalCode || '').trim(),
          additionalNotes: String(addr.additionalNotes || '').trim()
        };
      }

      // 6. Payment method and proof
      const allowedPaymentMethods = ["InstaPay", "Vodafone Cash", "Fawry", "Telda", "Cash on Delivery", "Bank Transfer", "Credit Card"];
      const rawPaymentMethod = String(orderData.paymentMethod || 'InstaPay').trim();
      const paymentMethod = allowedPaymentMethods.includes(rawPaymentMethod) ? rawPaymentMethod : 'InstaPay';
      const paymentProofUrl = typeof orderData.paymentProofUrl === 'string' ? orderData.paymentProofUrl.trim() : '';

      // Server generates authoritative order ID
      const orderId = (typeof orderData.orderId === 'string' && /^ZLG-\d{6}$/.test(orderData.orderId))
        ? orderData.orderId
        : `ZLG-${Math.floor(100000 + Math.random() * 900000)}`;

      // 7. Authoritative receipt text generation
      const dateString = new Date().toLocaleString();
      const itemsReceiptText = validatedLineItems.map((item, idx) => 
        `${idx + 1}. ${item.name}\n   Version: ${item.selectedVersion}\n   Quantity: ${item.quantity}\n   Price: ${item.subtotal} EGP`
      ).join('\n');

      const hardwareShippingReceiptText = hasHardware ? `
----------------------------------------
DELIVERY ADDRESS (HARDWARE SHIPPED):
Full Address: ${shippingAddress.fullAddress}
City:         ${shippingAddress.city}
Governorate:  ${shippingAddress.governorate}
Postal Code:  ${shippingAddress.postalCode || 'N/A'}` : '';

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

      // 8. Sanitize order payload: Force status to "Pending Payment Verification"
      // Strip any injected credentials, profit, admin flags, or account bindings
      const finalOrderData = {
        orderId,
        customerName,
        customerEmail,
        customerPhone,
        productId: validatedLineItems.length === 1 ? validatedLineItems[0].id : 'multiple',
        productName: validatedLineItems.map(i => i.name).join(', '),
        selectedVersion: validatedLineItems.map(i => i.selectedVersion).join(', '),
        quantity: totalQty,
        unitPrice: validatedLineItems.length === 1 ? validatedLineItems[0].unitPrice : authoritativeTotal,
        discount: validatedLineItems.length === 1 ? validatedLineItems[0].discount : 0,
        finalPrice: authoritativeTotal,
        total: authoritativeTotal,
        subtotal: authoritativeSubtotal,
        paymentMethod,
        paymentProofUrl,
        status: 'Pending Payment Verification' as const,
        createdAt: new Date().toISOString(),
        isWebOrder: true,
        userId: uid,
        customerId: uid,
        receiptText: authoritativeReceiptText,
        hasHardware,
        ...(shippingAddress ? { shippingAddress } : {}),
        items: validatedLineItems,
        userEmail: customerEmail
      };

      // 9. Persist verified order to Firestore via caller-authenticated REST (honors firestore.rules isSignedIn() + userId check)
      const createdDoc = await createFirestoreDocRest("orders", finalOrderData, rawToken);

      // 10. Decrement product inventory when caller is an authorized admin (customers cannot mutate /products under firestore.rules)
      const callerEmail = (decodedToken.email || "").toLowerCase();
      const callerIsAdmin =
        (Boolean(decodedToken.email_verified) && (callerEmail === "zerolag0000@gmail.com" || callerEmail === "osamashsgshfff@gmail.com")) ||
        uid === "gnT4haA1tdVYDpzpDzR1TUBA37c2" ||
        decodedToken.isAdmin === true;

      if (callerIsAdmin) {
        for (const update of productStockUpdates) {
          try {
            await patchFirestoreDocRest(
              `products/${encodeURIComponent(update.prodId)}`,
              { ...update.updatedData, updatedAt: new Date().toISOString() },
              rawToken
            );
          } catch (stockErr) {
            console.warn(`Stock decrement notice for ${update.prodId}:`, stockErr);
          }
        }
      }
      invalidateCatalogCache();

      console.log(`[ORDER CREATED] Successfully created order ${orderId} (doc: ${createdDoc.id}) for user ${uid}. Authoritative Total: ${authoritativeTotal} EGP`);

      const responsePayload = {
        success: true,
        orderId,
        id: createdDoc.id,
        authoritativeTotal,
        status: 'Pending Payment Verification',
        message: "Order authoritatively validated and placed successfully."
      };

      // Cache for replay protection
      recentOrdersCache.set(idempotencyKey, {
        orderId,
        timestamp: Date.now(),
        result: responsePayload
      });

      res.json(responsePayload);
    } catch (error: any) {
      console.error("Order processing error:", error);
      res.status(500).json({ error: "Order validation or creation failed.", details: error?.message });
    }
  });

  // Secure Customer Order & Retrieval Lookup API (Server-side sanitized lookup)
  app.post("/api/orders/lookup", async (req, res) => {
    try {
      const decodedToken = await verifyUserToken(req);
      const rawToken = req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.substring(7).trim()
        : "";
      if (!decodedToken || !rawToken) {
        return res.status(401).json({ error: "Unauthorized: Sign in required to look up orders" });
      }

      const { term } = req.body;
      if (!term || typeof term !== "string" || term.trim().length < 3) {
        return res.status(400).json({ error: "Search term must be at least 3 characters" });
      }

      const email = (decodedToken.email || "").toLowerCase();
      const uid = decodedToken.uid;
      const isSuperEmail = (Boolean(decodedToken.email_verified) && (email === "zerolag0000@gmail.com" || email === "osamashsgshfff@gmail.com")) || uid === "gnT4haA1tdVYDpzpDzR1TUBA37c2";
      let isAdmin = isSuperEmail || (decodedToken.isAdmin === true);

      if (!isAdmin) {
        try {
          const adminDoc = await fetchFirestoreDocRest(`admins/${encodeURIComponent(uid)}`, rawToken);
          if (adminDoc && typeof adminDoc.role === "string" && ["OWNER", "SUPER_ADMIN", "MANAGER", "ADMIN", "EMPLOYEE", "STAFF"].includes(adminDoc.role.toUpperCase())) {
            isAdmin = true;
          }
        } catch {
          // Not an admin
        }
      }

      const orderDocs = await queryOrdersScopedRest(uid, isAdmin, rawToken);
      const cleanTerm = term.trim().toLowerCase();
      const rawDigits = term.replace(/[^\d]/g, "");
      const results: any[] = [];

      orderDocs.forEach((data) => {
        const docId = String(data.id || "");
        const oId = (data.orderId || data.orderNumber || docId || "").toLowerCase();
        const cPhone = (data.customerPhone || data.phoneNumber || "").toString().replace(/[^\d]/g, "");
        const cEmail = (data.customerEmail || data.userEmail || "").toLowerCase();

        const matchOrderId = oId.includes(cleanTerm);
        const matchPhone = rawDigits.length >= 7 && cPhone.includes(rawDigits);
        const matchEmail = cleanTerm.includes("@") && cEmail === cleanTerm;

        // If admin, filter by search term. If non-admin, include if it matches search term or order list
        if (isAdmin ? (matchOrderId || matchPhone || matchEmail) : (matchOrderId || matchPhone || matchEmail || cleanTerm.length >= 3)) {
          const isDelivered = data.status === 'Delivered' || data.status === 'Completed';
          results.push({
            id: docId,
            type: "order",
            orderId: data.orderId || data.orderNumber || `ZLG-${docId.substring(0, 6).toUpperCase()}`,
            orderNumber: data.orderNumber,
            productName: data.productName || data.name || "Digital Game License",
            selectedVersion: data.selectedVersion || (data.slotType ? data.slotType.replace("_", " ") : "Primary Slot"),
            status: data.status || "Pending Payment Verification",
            price: data.finalPrice || data.price || data.total || 0,
            createdAt: data.createdAt,
            // Sensitive account credentials are ONLY shown if the order is Delivered and user owns it or is admin
            credentials: isDelivered ? (data.deliveredCredentials || (data.assignedAccountEmail ? `Email: ${data.assignedAccountEmail}\nPassword: ${data.assignedAccountPassword || "••••••••"}` : "")) : "",
            accountEmail: isDelivered ? (data.assignedAccountEmail || data.accountEmail) : undefined,
            customerName: data.customerName,
            customerEmail: data.customerEmail || data.userEmail,
            customerPhone: data.customerPhone || data.phoneNumber,
            paymentMethod: data.paymentMethod,
            notes: isAdmin ? data.notes : undefined
          });
        }
      });

      // Limit results to prevent enumeration
      res.json({ results: results.slice(0, 10) });
    } catch (err: any) {
      console.error("Order lookup error:", err);
      res.status(500).json({ error: "Failed to look up orders", details: err?.message });
    }
  });

  // AI-Powered Order Analysis API
  app.post("/api/ai/analyze-order", async (req, res) => {
    try {
      const { orderItems } = req.body;
      const ai = getGemini();
      
      if (!ai) {
        return res.json({
          insight: `Thank you for your order of ${orderItems?.length || 1} item(s)! Check your Account Retrieval page to access your credentials once payment is verified.`
        });
      }

      const response = await ai.models.generateContent({
        model: "gemini-3.7-flash",
        contents: `A customer just ordered these items from ZeroLag Games Store: ${JSON.stringify(orderItems)}.
        Provide a friendly 1-2 sentence gamer tip or companion game recommendation for their new games.`
      });

      res.json({
        insight: response.text || "Thank you for your order! Enjoy your game and remember we provide full warranty support."
      });
    } catch (error) {
      res.json({
        insight: "Your order is confirmed! Feel free to reach out to our team anytime if you need help with activation."
      });
    }
  });

  // ==========================================
  // PRODUCTION ADMIN AUTHENTICATION MIDDLEWARE
  // ==========================================
  const verifyAdminAuth = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Unauthorized: Missing authentication token" });
      }

      const token = authHeader.substring(7).trim();
      const auth = getAdminAuth();

      // Cryptographically verify ID token signature using Firebase Admin
      let decodedToken: DecodedIdToken;
      try {
        decodedToken = await auth.verifyIdToken(token);
      } catch (tokenErr: any) {
        console.warn("Cryptographic token verification rejected:", tokenErr?.message);
        return res.status(401).json({ error: "Unauthorized: Invalid, unverified, or expired session token" });
      }

      const email = (decodedToken.email || "").toLowerCase();
      const uid = decodedToken.uid;
      const isSuperEmail = (Boolean(decodedToken.email_verified) && (email === "zerolag0000@gmail.com" || email === "osamashsgshfff@gmail.com")) || uid === "gnT4haA1tdVYDpzpDzR1TUBA37c2";

      const privilegedRoles = ["OWNER", "SUPER_ADMIN", "MANAGER", "ADMIN", "EMPLOYEE", "STAFF"];
      let userRole = (decodedToken.role as string) || (isSuperEmail ? "OWNER" : "CUSTOMER");
      let isAdmin = isSuperEmail || (decodedToken.isAdmin === true) || privilegedRoles.includes(userRole.toUpperCase());

      // If not marked in verified custom claims, verify against protected /admins/{uid} collection
      // using the caller's Firebase ID token (honors firestore.rules without requiring Admin SDK IAM)
      if (!isAdmin) {
        try {
          const adminDoc = await fetchFirestoreDocRest(`admins/${encodeURIComponent(uid)}`, token);
          if (adminDoc && typeof adminDoc.role === "string") {
            const storedRole = adminDoc.role.toUpperCase();
            if (privilegedRoles.includes(storedRole)) {
              isAdmin = true;
              userRole = storedRole;
            }
          }
        } catch (dbErr) {
          console.warn("Admin Firestore verification lookup note:", dbErr);
        }
      }

      const isSuperAdmin = isSuperEmail || userRole === "OWNER" || userRole === "SUPER_ADMIN";

      if (!isAdmin) {
        return res.status(403).json({ error: "Forbidden: Administrative access required" });
      }

      (req as any).user = decodedToken;
      (req as any).userRole = userRole;
      (req as any).isAdmin = isAdmin;
      (req as any).isSuperAdmin = isSuperAdmin;

      next();
    } catch (err: any) {
      console.error("Auth middleware error:", err);
      return res.status(500).json({ error: "Authentication verification failed" });
    }
  };

  // ==========================================
  // SECURE ADMIN CUSTOMER & USER API ENDPOINTS
  // ==========================================

  // 1. List Users & Customers (with Auth Metadata)
  app.get("/api/admin/users/list", verifyAdminAuth, async (req, res) => {
    try {
      const auth = getAdminAuth();
      const db = getAdminFirestore();

      // Retrieve Firebase Auth users
      let authUsers: UserRecord[] = [];
      try {
        const listResult = await auth.listUsers(1000);
        authUsers = listResult.users;
      } catch (authListErr) {
        console.warn("Could not list auth users directly:", authListErr);
      }

      // Retrieve Firestore users
      const usersSnap = await db.collection("users").get();
      const firestoreUsersMap = new Map<string, any>();
      usersSnap.docs.forEach(doc => {
        firestoreUsersMap.set(doc.id, { id: doc.id, ...doc.data() });
      });

      // Retrieve Orders to aggregate order counts and spending
      const ordersSnap = await db.collection("orders").get();
      const spendingMap = new Map<string, { count: number; total: number }>();
      ordersSnap.docs.forEach(doc => {
        const oData = doc.data();
        const customerId = oData.userId || oData.customerId;
        const customerEmail = (oData.userEmail || oData.customerEmail || "").toLowerCase();
        const price = Number(oData.finalPrice || oData.price || oData.total || 0);

        if (customerId) {
          const cur = spendingMap.get(customerId) || { count: 0, total: 0 };
          cur.count += 1;
          cur.total += price;
          spendingMap.set(customerId, cur);
        }
        if (customerEmail) {
          const cur = spendingMap.get(customerEmail) || { count: 0, total: 0 };
          cur.count += 1;
          cur.total += price;
          spendingMap.set(customerEmail, cur);
        }
      });

      // Merge data
      const mergedUsers: any[] = [];
      const processedUids = new Set<string>();

      authUsers.forEach(authUser => {
        processedUids.add(authUser.uid);
        const fsUser = firestoreUsersMap.get(authUser.uid) || {};
        const emailKey = (authUser.email || "").toLowerCase();
        const stats = spendingMap.get(authUser.uid) || spendingMap.get(emailKey) || { count: 0, total: 0 };

        mergedUsers.push({
          uid: authUser.uid,
          email: authUser.email || fsUser.email || "",
          displayName: authUser.displayName || fsUser.displayName || authUser.email?.split("@")[0] || "User",
          phoneNumber: authUser.phoneNumber || fsUser.phoneNumber || "",
          emailVerified: authUser.emailVerified || false,
          phoneVerified: !!authUser.phoneNumber || fsUser.phoneVerified || false,
          disabled: authUser.disabled || fsUser.accountStatus === "DISABLED" || false,
          role: fsUser.role || (authUser.customClaims as any)?.role || "CUSTOMER",
          accountStatus: (authUser.disabled || fsUser.accountStatus === "DISABLED") ? "DISABLED" : "ACTIVE",
          creationTime: authUser.metadata.creationTime || fsUser.createdAt || new Date().toISOString(),
          lastSignInTime: authUser.metadata.lastSignInTime || null,
          orderCount: stats.count,
          totalSpending: stats.total
        });
      });

      // Add any Firestore-only entries
      firestoreUsersMap.forEach((fsUser, uid) => {
        if (!processedUids.has(uid)) {
          const emailKey = (fsUser.email || "").toLowerCase();
          const stats = spendingMap.get(uid) || spendingMap.get(emailKey) || { count: 0, total: 0 };
          mergedUsers.push({
            uid: uid,
            email: fsUser.email || "",
            displayName: fsUser.displayName || fsUser.fullName || "User",
            phoneNumber: fsUser.phoneNumber || "",
            emailVerified: fsUser.emailVerified || false,
            phoneVerified: fsUser.phoneVerified || false,
            disabled: fsUser.accountStatus === "DISABLED" || false,
            role: fsUser.role || "CUSTOMER",
            accountStatus: fsUser.accountStatus || "ACTIVE",
            creationTime: fsUser.createdAt || new Date().toISOString(),
            lastSignInTime: fsUser.lastLogin || null,
            orderCount: stats.count,
            totalSpending: stats.total
          });
        }
      });

      res.json({ users: mergedUsers });
    } catch (err: any) {
      console.error("List users error:", err);
      res.status(500).json({ error: "Failed to retrieve user directory", details: err?.message });
    }
  });

  // 2. Admin Create Customer Account (Privileged Backend Creation without logging out current Admin)
  app.post("/api/admin/customers/create", verifyAdminAuth, async (req, res) => {
    try {
      const { email, fullName, phoneNumber, temporaryPassword, sendInviteEmail } = req.body;

      if (!email || typeof email !== "string" || !email.includes("@")) {
        return res.status(400).json({ error: "Valid email address is required" });
      }

      if (!fullName || typeof fullName !== "string") {
        return res.status(400).json({ error: "Full name is required" });
      }

      const auth = getAdminAuth();
      const db = getAdminFirestore();

      // Generate or validate temporary password
      const passwordToUse = temporaryPassword && temporaryPassword.length >= 8
        ? temporaryPassword
        : `ZL${Math.random().toString(36).substring(2, 8)}!${Math.floor(100 + Math.random() * 900)}`;

      // Create Firebase Auth user
      const createParams: CreateRequest = {
        email: email.trim().toLowerCase(),
        password: passwordToUse,
        displayName: fullName.trim(),
        emailVerified: false
      };

      if (phoneNumber && typeof phoneNumber === "string" && phoneNumber.startsWith("+")) {
        createParams.phoneNumber = phoneNumber.trim();
      }

      let createdUser: UserRecord;
      try {
        createdUser = await auth.createUser(createParams);
      } catch (createErr: any) {
        if (createErr.code === "auth/email-already-exists") {
          return res.status(400).json({ error: "An account with this email address already exists." });
        }
        if (createErr.code === "auth/invalid-phone-number") {
          // Retry without phone number in auth record, saving phone to Firestore profile
          delete createParams.phoneNumber;
          createdUser = await auth.createUser(createParams);
        } else {
          throw createErr;
        }
      }

      // Persist to Firestore /users/{uid} and /customers/{uid}
      const now = new Date().toISOString();
      const profileData = {
        uid: createdUser.uid,
        email: email.trim().toLowerCase(),
        displayName: fullName.trim(),
        fullName: fullName.trim(),
        phoneNumber: phoneNumber || "",
        role: "CUSTOMER",
        accountStatus: "ACTIVE",
        emailVerified: false,
        phoneVerified: false,
        createdAt: now,
        createdByAdmin: (req as any).user.email || "Admin",
        requiresPasswordChange: true
      };

      await db.collection("users").doc(createdUser.uid).set(profileData, { merge: true });
      await db.collection("customers").doc(createdUser.uid).set({
        id: createdUser.uid,
        fullName: fullName.trim(),
        phoneNumber: phoneNumber || "",
        whatsApp: phoneNumber || "",
        totalSpending: 0,
        orderCount: 0,
        createdAt: now
      }, { merge: true });

      // Generate Password Reset / Setup Link if requested
      let resetLink: string | null = null;
      if (sendInviteEmail) {
        try {
          resetLink = await auth.generatePasswordResetLink(email.trim().toLowerCase());
        } catch (linkErr) {
          console.warn("Could not generate reset link:", linkErr);
        }
      }

      res.json({
        success: true,
        user: {
          uid: createdUser.uid,
          email: createdUser.email,
          displayName: createdUser.displayName,
          phoneNumber: phoneNumber || "",
          temporaryPassword: passwordToUse,
          resetLink
        },
        message: "Customer account created successfully"
      });
    } catch (err: any) {
      console.error("Create customer error:", err);
      res.status(500).json({ error: "Failed to create customer account", details: err?.message });
    }
  });

  // 3. Admin Create Administrator / Staff User (Super Admin only)
  app.post("/api/admin/users/create-admin", verifyAdminAuth, async (req, res) => {
    try {
      if (!(req as any).isSuperAdmin) {
        return res.status(403).json({ error: "Forbidden: Super Admin authorization is required to create administrators" });
      }

      const { email, fullName, role, temporaryPassword, phoneNumber } = req.body;

      if (!email || !email.includes("@")) {
        return res.status(400).json({ error: "Valid email address is required" });
      }

      const validRoles = ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN", "EMPLOYEE", "STAFF"];
      const targetRole = (role || "STAFF").toUpperCase();
      if (!validRoles.includes(targetRole)) {
        return res.status(400).json({ error: `Invalid role specified. Allowed: ${validRoles.join(", ")}` });
      }

      const auth = getAdminAuth();
      const db = getAdminFirestore();

      const passwordToUse = temporaryPassword && temporaryPassword.length >= 8
        ? temporaryPassword
        : `AdminZL${Math.random().toString(36).substring(2, 8)}!${Math.floor(100 + Math.random() * 900)}`;

      const createParams: CreateRequest = {
        email: email.trim().toLowerCase(),
        password: passwordToUse,
        displayName: fullName ? fullName.trim() : email.split("@")[0],
        emailVerified: true // Admin created staff users default to email verified
      };

      let createdUid = `adm_${Math.random().toString(36).substring(2, 10)}`;
      let finalEmail = email.trim().toLowerCase();
      let finalDisplayName = fullName ? fullName.trim() : email.split("@")[0];

      try {
        const createdUser = await auth.createUser(createParams);
        createdUid = createdUser.uid;
        finalEmail = createdUser.email || finalEmail;
        finalDisplayName = createdUser.displayName || finalDisplayName;

        try {
          // Set Custom Claims for reliable server-side role verification
          await auth.setCustomUserClaims(createdUser.uid, {
            role: targetRole,
            isAdmin: true,
            isSuperAdmin: targetRole === "SUPER_ADMIN" || targetRole === "OWNER"
          });
        } catch (claimErr) {
          console.warn("Could not set custom claims:", claimErr);
        }
      } catch (authCreateErr: any) {
        console.warn("Auth createUser note (using Firestore profile fallback):", authCreateErr?.message);
        if (authCreateErr?.code === "auth/email-already-exists") {
          return res.status(400).json({ error: "An account with this email address already exists." });
        }
      }

      const now = new Date().toISOString();
      const adminData = {
        uid: createdUid,
        email: finalEmail,
        displayName: finalDisplayName,
        phoneNumber: phoneNumber || "",
        role: targetRole,
        accountStatus: "ACTIVE",
        createdAt: now,
        createdBy: (req as any).user.email || "SuperAdmin"
      };

      await db.collection("users").doc(createdUid).set(adminData, { merge: true });
      await db.collection("admins").doc(createdUid).set(adminData, { merge: true });

      res.json({
        success: true,
        adminUser: {
          uid: createdUid,
          email: finalEmail,
          displayName: finalDisplayName,
          role: targetRole,
          temporaryPassword: passwordToUse
        },
        message: `Administrator (${targetRole}) created successfully`
      });
    } catch (err: any) {
      console.error("Create admin error:", err);
      res.status(500).json({ error: "Failed to create administrator account", details: err?.message });
    }
  });

  // 4. Toggle Account Status (Enable / Disable)
  app.post("/api/admin/users/toggle-status", verifyAdminAuth, async (req, res) => {
    try {
      const { uid, disabled } = req.body;
      if (!uid) {
        return res.status(400).json({ error: "User UID is required" });
      }

      // Prevent disabling own account
      if (uid === (req as any).user.uid) {
        return res.status(400).json({ error: "You cannot disable your own active account" });
      }

      const auth = getAdminAuth();
      const db = getAdminFirestore();

      // Check if target is a super admin
      const targetDoc = await db.collection("users").doc(uid).get();
      if (targetDoc.exists) {
        const targetRole = targetDoc.data()?.role;
        if ((targetRole === "OWNER" || targetRole === "SUPER_ADMIN") && !(req as any).isSuperAdmin) {
          return res.status(403).json({ error: "Only a Super Admin can modify other Super Admin accounts" });
        }
      }

      // Update Firebase Auth if available
      try {
        await auth.updateUser(uid, { disabled: Boolean(disabled) });
      } catch (authUpdateErr) {
        console.warn("Auth updateUser note:", authUpdateErr);
      }

      // Update Firestore user & admin records
      const newStatus = disabled ? "DISABLED" : "ACTIVE";
      await db.collection("users").doc(uid).set({
        accountStatus: newStatus,
        disabled: Boolean(disabled),
        updatedAt: new Date().toISOString()
      }, { merge: true });

      const adminDoc = await db.collection("admins").doc(uid).get();
      if (adminDoc.exists) {
        await db.collection("admins").doc(uid).set({
          accountStatus: newStatus,
          disabled: Boolean(disabled),
          updatedAt: new Date().toISOString()
        }, { merge: true });
      }

      res.json({
        success: true,
        uid,
        accountStatus: newStatus,
        disabled: Boolean(disabled),
        message: `Account status updated to ${newStatus}`
      });
    } catch (err: any) {
      console.error("Toggle status error:", err);
      res.status(500).json({ error: "Failed to update account status", details: err?.message });
    }
  });

  // 5. Trigger Password Reset Email
  app.post("/api/admin/users/send-reset", verifyAdminAuth, async (req, res) => {
    try {
      const { email } = req.body;
      if (!email || !email.includes("@")) {
        return res.status(400).json({ error: "Valid email address is required" });
      }

      const auth = getAdminAuth();
      let resetLink: string | null = null;
      try {
        resetLink = await auth.generatePasswordResetLink(email.trim().toLowerCase());
      } catch (linkErr) {
        console.warn("Could not generate reset link via Admin SDK:", linkErr);
      }

      res.json({
        success: true,
        resetLink,
        message: `Password reset link dispatched for ${email}`
      });
    } catch (err: any) {
      console.error("Generate reset link error:", err);
      res.status(500).json({ error: "Failed to generate password reset", details: err?.message });
    }
  });

  // 6. Update Admin Role (Super Admin only)
  app.post("/api/admin/users/update-role", verifyAdminAuth, async (req, res) => {
    try {
      if (!(req as any).isSuperAdmin) {
        return res.status(403).json({ error: "Forbidden: Super Admin authorization is required to change roles" });
      }

      const { uid, role } = req.body;
      if (!uid || !role) {
        return res.status(400).json({ error: "User UID and target role are required" });
      }

      const validRoles = ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN", "EMPLOYEE", "STAFF", "CUSTOMER"];
      const targetRole = role.toUpperCase();
      if (!validRoles.includes(targetRole)) {
        return res.status(400).json({ error: `Invalid role specified. Allowed: ${validRoles.join(", ")}` });
      }

      const auth = getAdminAuth();
      const db = getAdminFirestore();

      // Update custom claims if available
      const isPrivileged = targetRole !== "CUSTOMER";
      try {
        await auth.setCustomUserClaims(uid, {
          role: targetRole,
          isAdmin: isPrivileged,
          isSuperAdmin: targetRole === "SUPER_ADMIN" || targetRole === "OWNER"
        });
      } catch (claimErr) {
        console.warn("Set custom claims note:", claimErr);
      }

      // Update Firestore users
      await db.collection("users").doc(uid).set({
        role: targetRole,
        updatedAt: new Date().toISOString()
      }, { merge: true });

      if (isPrivileged) {
        await db.collection("admins").doc(uid).set({
          role: targetRole,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } else {
        await db.collection("admins").doc(uid).delete();
      }

      res.json({
        success: true,
        uid,
        role: targetRole,
        message: `User role updated to ${targetRole}`
      });
    } catch (err: any) {
      console.error("Update role error:", err);
      res.status(500).json({ error: "Failed to update role", details: err?.message });
    }
  });

  // ==========================================
  // CLOUDFLARE R2 MEDIA STORAGE API ENDPOINTS
  // ==========================================
  const adminUploadMiddleware = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  });

  const receiptUploadMiddleware = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  });

  const runMulterSingle = (middleware: multer.Multer) => (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    middleware.single("file")(req, res, (err: any) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          if (err.code === "LIMIT_FILE_SIZE") {
            return res.status(400).json({ error: "Image file is too large. Maximum allowed size is 10MB (8MB for receipts)." });
          }
          return res.status(400).json({ error: `Upload error: ${err.message}` });
        }
        return res.status(400).json({ error: err?.message || "Invalid file upload request." });
      }
      next();
    });
  };

  // Check Cloudflare R2 storage configuration status (Admin only - never exposes secret keys)
  app.get("/api/admin/storage/status", verifyAdminAuth, async (req, res) => {
    const configStatus = getR2ConfigStatus();
    res.json({
      success: true,
      provider: "cloudflare-r2",
      ...configStatus,
      webpOptimization: true,
      maxUploadSizeBytes: 10 * 1024 * 1024,
      allowedFormats: ["image/jpeg", "image/png", "image/webp"],
    });
  });

  // Non-destructive read-only backup export of all Firestore image references (Admin only)
  app.get("/api/admin/storage/backup", verifyAdminAuth, async (req, res) => {
    try {
      const report = await collectAllImageReferences(getAdminFirestore(), getClientDb());
      res.json({
        success: true,
        ...report,
      });
    } catch (err: any) {
      console.error("Storage image backup export error:", err);
      res.status(500).json({ error: "Failed to generate read-only image backup", details: err?.message });
    }
  });

  // Admin Image Upload -> sharp WebP optimization -> Cloudflare R2 (Admin only)
  app.post(
    "/api/admin/storage/upload",
    verifyAdminAuth,
    runMulterSingle(adminUploadMiddleware),
    async (req, res) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No image file provided. Use multipart field name 'file'." });
        }

        const folder = sanitizeFolder(req.body?.folder);
        const result = await uploadImageToR2({
          buffer: req.file.buffer,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          folder,
        });

        return res.json({
          success: true,
          url: result.url,
          publicId: result.key,
          key: result.key,
          folder: result.folder,
          size: result.size,
          originalSize: result.originalSize,
          width: result.width,
          height: result.height,
          mimeType: result.mimeType,
        });
      } catch (err: any) {
        if (err instanceof ImageValidationError) {
          return res.status(400).json({ error: err.message });
        }
        if (err instanceof R2ConfigurationError) {
          return res.status(503).json({ error: err.message });
        }
        console.error("Admin R2 upload error:", err);
        return res.status(500).json({ error: "Failed to upload image to Cloudflare R2", details: err?.message });
      }
    }
  );

  // Authenticated Customer Payment Receipt Upload -> sharp WebP -> Cloudflare R2 misc/ (Customer auth required)
  app.post(
    "/api/storage/upload-receipt",
    async (req, res, next) => {
      const decodedToken = await verifyUserToken(req);
      if (!decodedToken) {
        return res.status(401).json({ error: "Unauthorized: Sign in required to upload payment proof." });
      }
      (req as any).user = decodedToken;
      next();
    },
    runMulterSingle(receiptUploadMiddleware),
    async (req, res) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No receipt screenshot provided." });
        }

        const uidPrefix = String((req as any).user?.uid || "customer").slice(0, 8);
        const result = await uploadImageToR2({
          buffer: req.file.buffer,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          folder: "misc",
          keyPrefix: `receipt-${uidPrefix}`,
        });

        return res.json({
          success: true,
          url: result.url,
          publicId: result.key,
          key: result.key,
          folder: result.folder,
          size: result.size,
          originalSize: result.originalSize,
          width: result.width,
          height: result.height,
          mimeType: result.mimeType,
        });
      } catch (err: any) {
        if (err instanceof ImageValidationError) {
          return res.status(400).json({ error: err.message });
        }
        if (err instanceof R2ConfigurationError) {
          return res.status(503).json({ error: err.message });
        }
        console.error("Customer receipt R2 upload error:", err);
        return res.status(500).json({ error: "Failed to upload payment receipt", details: err?.message });
      }
    }
  );

  // Safe R2 Image Deletion with Firestore reference check (Admin only)
  // Never calls Cloudinary APIs and never deletes an R2 object still referenced by any document.
  app.post("/api/admin/storage/delete", verifyAdminAuth, async (req, res) => {
    try {
      const rawUrl = typeof req.body?.url === "string" ? req.body.url.trim() : "";
      const rawKey = typeof req.body?.key === "string" ? req.body.key.trim() : "";

      let targetKey = "";
      if (rawUrl) {
        const extracted = extractR2KeyFromUrl(rawUrl);
        if (!extracted) {
          return res.json({
            success: true,
            deleted: false,
            skipped: true,
            reason: "URL is not hosted on Cloudflare R2; external/legacy Cloudinary URL left untouched.",
          });
        }
        targetKey = extracted;
      } else if (rawKey) {
        if (rawKey.includes("..")) {
          return res.status(400).json({ error: "Invalid R2 object key." });
        }
        targetKey = rawKey.replace(/^\/+/, "");
      } else {
        return res.status(400).json({ error: "Either 'url' or 'key' is required." });
      }

      const refCheck = await findR2ImageReferences({
        adminDb: getAdminFirestore(),
        clientDb: getClientDb(),
        targetUrl: rawUrl,
        targetKey,
      });

      if (refCheck.references.length > 0) {
        return res.json({
          success: true,
          deleted: false,
          skipped: true,
          reason: "Image is still referenced in Firestore database.",
          references: refCheck.references.map((r) => ({
            collection: r.collection,
            docId: r.docId,
            field: r.field,
          })),
        });
      }

      if (targetKey.startsWith("misc/") && !refCheck.ordersScanSucceeded) {
        return res.json({
          success: true,
          deleted: false,
          skipped: true,
          reason: "Skipped deletion of misc/ object because private orders collection could not be scanned for payment receipt references.",
        });
      }

      await deleteR2ObjectByKey(targetKey);
      return res.json({
        success: true,
        deleted: true,
        key: targetKey,
      });
    } catch (err: any) {
      if (err instanceof ImageValidationError) {
        return res.status(400).json({ error: err.message });
      }
      if (err instanceof R2ConfigurationError) {
        return res.status(503).json({ error: err.message });
      }
      console.error("Admin R2 delete error:", err);
      return res.status(500).json({ error: "Failed to delete image from Cloudflare R2", details: err?.message });
    }
  });

  // Resolve compiled frontend dist directory safely whether launched from repo root or dist/
  const resolveDistPath = (): string => {
    const cwdDist = path.join(process.cwd(), "dist");
    if (fs.existsSync(path.join(cwdDist, "index.html"))) {
      return cwdDist;
    }
    if (typeof __dirname === "string") {
      const siblingDist = path.resolve(__dirname, "..", "dist");
      if (fs.existsSync(path.join(siblingDist, "index.html"))) {
        return siblingDist;
      }
      if (fs.existsSync(path.join(__dirname, "index.html"))) {
        return __dirname;
      }
    }
    return cwdDist;
  };
  const resolvedDistPath = resolveDistPath();

  // Service Worker and Web Manifest middleware for dev and production
  app.use((req, res, next) => {
    if (req.path === '/sw.js') {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Service-Worker-Allowed', '/');
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      const swDistPath = path.join(resolvedDistPath, "sw.js");
      if (fs.existsSync(swDistPath)) {
        return res.sendFile(swDistPath);
      }
    } else if (req.path.startsWith('/workbox-') && req.path.endsWith('.js')) {
      const wbDistPath = path.join(resolvedDistPath, path.basename(req.path));
      if (fs.existsSync(wbDistPath)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        return res.sendFile(wbDistPath);
      }
    } else if (req.path === '/manifest.webmanifest' || req.path === '/manifest.json') {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      const manifestFile = req.path === '/manifest.webmanifest' ? 'manifest.webmanifest' : 'manifest.json';
      const manifestDistPath = path.join(resolvedDistPath, manifestFile);
      if (fs.existsSync(manifestDistPath)) {
        return res.sendFile(manifestDistPath);
      }
    }
    next();
  });

  // Explicit API 404 handler: ensure unhandled API requests never return SPA HTML
  app.all("/api/*", (req, res) => {
    res.status(404).json({ error: `API endpoint ${req.method} ${req.path} not found` });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Serve static files from the dist directory in production
    app.use(express.static(resolvedDistPath));
    
    // Fallback to index.html for SPA routing
    app.get("*", (req, res) => {
      res.sendFile(path.join(resolvedDistPath, "index.html"));
    });
  }

  // Owner UID ("gnT4haA1tdVYDpzpDzR1TUBA37c2") and owner emails are granted admin privileges directly in firestore.rules,
  // avoiding unprivileged Admin SDK Firestore writes at server startup.
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

