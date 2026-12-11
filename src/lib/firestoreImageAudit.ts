import type { Firestore as AdminFirestore } from "firebase-admin/firestore";
import {
  collection as clientCollection,
  getDocs as clientGetDocs,
  type Firestore as ClientFirestore,
} from "firebase/firestore";
import { extractR2KeyFromUrl } from "./r2Server";
import { getStrictImageOriginStatus } from "./imageUtils";

export interface AuditedImageReference {
  collection: string;
  docId: string;
  title?: string;
  field: string;
  url: string;
  origin: "r2" | "cloudinary" | "external" | "missing";
  r2Key?: string | null;
}

export interface AuditedProductGap {
  docId: string;
  name: string;
  imageUrl: string;
  origin: "r2" | "cloudinary" | "external" | "missing";
  galleryCount: number;
}

export interface ImageAuditReport {
  generatedAt: string;
  ordersScanSucceeded: boolean;
  ordersScanNote?: string;
  summary: {
    totalReferences: number;
    r2Count: number;
    cloudinaryCount: number;
    externalCount: number;
    productsTotal: number;
    productsMissingImage: number;
    productsOnCloudinary: number;
    productsOnR2: number;
  };
  references: AuditedImageReference[];
  productsRequiringAttention: AuditedProductGap[];
}

interface RawDocEntry {
  id: string;
  data: Record<string, any>;
}

async function readCollectionSafe(
  collectionName: string,
  adminDb: AdminFirestore | null,
  clientDb: ClientFirestore | null
): Promise<{ docs: RawDocEntry[]; usedFallback: boolean; error?: string }> {
  if (adminDb) {
    try {
      const snap = await adminDb.collection(collectionName).get();
      return {
        docs: snap.docs.map((d) => ({ id: d.id, data: (d.data() || {}) as Record<string, any> })),
        usedFallback: false,
      };
    } catch (adminErr: any) {
      if (!clientDb) {
        return { docs: [], usedFallback: false, error: adminErr?.message || "Admin read failed" };
      }
    }
  }

  if (clientDb) {
    try {
      const snap = await clientGetDocs(clientCollection(clientDb, collectionName));
      return {
        docs: snap.docs.map((d) => ({ id: d.id, data: (d.data() || {}) as Record<string, any> })),
        usedFallback: true,
      };
    } catch (clientErr: any) {
      return { docs: [], usedFallback: true, error: clientErr?.message || "Client read failed" };
    }
  }

  return { docs: [], usedFallback: false, error: "No Firestore client available" };
}

function pushReference(
  list: AuditedImageReference[],
  collection: string,
  docId: string,
  field: string,
  rawUrl: unknown,
  title?: string
) {
  if (typeof rawUrl !== "string") return;
  const url = rawUrl.trim();
  if (!url) return;
  const info = getStrictImageOriginStatus(url);
  list.push({
    collection,
    docId,
    title,
    field,
    url,
    origin: info.origin,
    r2Key: extractR2KeyFromUrl(url),
  });
}

export async function collectAllImageReferences(
  adminDb: AdminFirestore | null,
  clientDb: ClientFirestore | null
): Promise<ImageAuditReport> {
  const references: AuditedImageReference[] = [];
  const productsRequiringAttention: AuditedProductGap[] = [];

  let productsTotal = 0;
  let productsMissingImage = 0;
  let productsOnCloudinary = 0;
  let productsOnR2 = 0;

  // 1. Products
  const productsRes = await readCollectionSafe("products", adminDb, clientDb);
  for (const doc of productsRes.docs) {
    productsTotal++;
    const data = doc.data;
    const title = String(data.name || doc.id);
    const coverUrl = typeof data.imageUrl === "string" ? data.imageUrl.trim() : "";
    const coverOrigin = getStrictImageOriginStatus(coverUrl).origin;

    if (coverOrigin === "missing") productsMissingImage++;
    else if (coverOrigin === "cloudinary" || coverOrigin === "external") productsOnCloudinary++;
    else if (coverOrigin === "r2") productsOnR2++;

    if (coverUrl) {
      pushReference(references, "products", doc.id, "imageUrl", coverUrl, title);
    }

    if (typeof data.coverUrl === "string" && data.coverUrl.trim()) {
      pushReference(references, "products", doc.id, "coverUrl", data.coverUrl, title);
    }

    const gallery = Array.isArray(data.galleryImages) ? data.galleryImages : [];
    gallery.forEach((imgUrl, idx) => {
      pushReference(references, "products", doc.id, `galleryImages[${idx}]`, imgUrl, title);
    });

    if (coverOrigin !== "r2") {
      productsRequiringAttention.push({
        docId: doc.id,
        name: title,
        imageUrl: coverUrl,
        origin: coverOrigin,
        galleryCount: gallery.length,
      });
    }
  }

  // 2. Featured Banners
  const bannersRes = await readCollectionSafe("featured_banners", adminDb, clientDb);
  for (const doc of bannersRes.docs) {
    const title = String(doc.data.title || doc.id);
    pushReference(references, "featured_banners", doc.id, "imageUrl", doc.data.imageUrl, title);
    pushReference(references, "featured_banners", doc.id, "mobileImageUrl", doc.data.mobileImageUrl, title);
  }

  // 3. Homepage Sections
  const sectionsRes = await readCollectionSafe("homepage_sections", adminDb, clientDb);
  for (const doc of sectionsRes.docs) {
    const title = String(doc.data.title || doc.id);
    pushReference(references, "homepage_sections", doc.id, "bannerUrl", doc.data.bannerUrl, title);
  }

  // 4. Settings (taxonomy + store + any future docs)
  const settingsRes = await readCollectionSafe("settings", adminDb, clientDb);
  for (const doc of settingsRes.docs) {
    const data = doc.data;
    pushReference(references, "settings", doc.id, "logoUrl", data.logoUrl, doc.id);
    pushReference(references, "settings", doc.id, "faviconUrl", data.faviconUrl, doc.id);
    pushReference(references, "settings", doc.id, "heroBannerUrl", data.heroBannerUrl, doc.id);

    if (Array.isArray(data.categories)) {
      data.categories.forEach((cat: any, cIdx: number) => {
        if (cat && typeof cat === "object") {
          pushReference(
            references,
            "settings",
            doc.id,
            `categories[${cIdx}].imageUrl`,
            cat.imageUrl,
            cat.name
          );
          if (Array.isArray(cat.subcategories)) {
            cat.subcategories.forEach((sub: any, sIdx: number) => {
              if (sub && typeof sub === "object" && sub.imageUrl) {
                pushReference(
                  references,
                  "settings",
                  doc.id,
                  `categories[${cIdx}].subcategories[${sIdx}].imageUrl`,
                  sub.imageUrl,
                  `${cat.name || "Category"} / ${sub.name || sIdx}`
                );
              }
            });
          }
        }
      });
    }
  }

  // 5. Payment Methods
  const paymentsRes = await readCollectionSafe("payment_methods", adminDb, clientDb);
  for (const doc of paymentsRes.docs) {
    const title = String(doc.data.name || doc.id);
    pushReference(references, "payment_methods", doc.id, "qrImage", doc.data.qrImage, title);
  }

  // 6. Flash Deals / Config / Media Library
  for (const colName of ["flash_deals", "config", "media_library"]) {
    const res = await readCollectionSafe(colName, adminDb, clientDb);
    for (const doc of res.docs) {
      const title = String(doc.data.title || doc.data.name || doc.id);
      pushReference(references, colName, doc.id, "imageUrl", doc.data.imageUrl, title);
      pushReference(references, colName, doc.id, "bannerUrl", doc.data.bannerUrl, title);
      pushReference(references, colName, doc.id, "heroBanner", doc.data.heroBanner, title);
      pushReference(references, colName, doc.id, "logoUrl", doc.data.logoUrl, title);
      pushReference(references, colName, doc.id, "url", doc.data.url, title);
    }
  }

  // 7. Orders (private collection - Admin SDK only)
  let ordersScanSucceeded = false;
  let ordersScanNote: string | undefined;
  if (adminDb) {
    try {
      const ordersSnap = await adminDb.collection("orders").get();
      ordersScanSucceeded = true;
      ordersSnap.docs.forEach((doc) => {
        const data = doc.data() || {};
        pushReference(
          references,
          "orders",
          doc.id,
          "paymentProofUrl",
          data.paymentProofUrl,
          String(data.orderNumber || doc.id)
        );
      });
    } catch (err: any) {
      ordersScanSucceeded = false;
      ordersScanNote = err?.message || "Orders collection could not be scanned with Admin SDK.";
    }
  } else {
    ordersScanNote = "Admin Firestore SDK unavailable for orders scan.";
  }

  const r2Count = references.filter((r) => r.origin === "r2").length;
  const cloudinaryCount = references.filter((r) => r.origin === "cloudinary").length;
  const externalCount = references.filter((r) => r.origin === "external").length;

  return {
    generatedAt: new Date().toISOString(),
    ordersScanSucceeded,
    ordersScanNote,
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
  };
}

export async function findR2ImageReferences(params: {
  adminDb: AdminFirestore | null;
  clientDb: ClientFirestore | null;
  targetUrl?: string;
  targetKey: string;
}): Promise<{
  references: AuditedImageReference[];
  ordersScanSucceeded: boolean;
}> {
  const report = await collectAllImageReferences(params.adminDb, params.clientDb);
  const normalizedKey = params.targetKey.replace(/^\/+/, "").trim();
  const normalizedUrl = (params.targetUrl || "").trim();

  const matches = report.references.filter((ref) => {
    if (normalizedUrl && ref.url === normalizedUrl) return true;
    if (ref.r2Key && ref.r2Key === normalizedKey) return true;
    return false;
  });

  return {
    references: matches,
    ordersScanSucceeded: report.ordersScanSucceeded,
  };
}
