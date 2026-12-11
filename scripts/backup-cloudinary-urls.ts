import "dotenv/config";
import fs from "fs";
import path from "path";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore as getAdminFirestore, type Firestore as AdminFirestore } from "firebase-admin/firestore";
import { initializeApp as initClientApp, getApps as getClientApps } from "firebase/app";
import { getFirestore as getClientFirestore } from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";
import { collectAllImageReferences } from "../src/lib/firestoreImageAudit";

async function runBackup() {
  console.log("Starting non-destructive read-only backup of ZeroLag image URLs...");

  let adminDb: AdminFirestore | null = null;
  try {
    const adminApp = getApps().length > 0 ? getApps()[0]! : initializeApp({ projectId: firebaseConfig.projectId });
    adminDb = getAdminFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
  } catch (err: any) {
    console.warn("Firebase Admin SDK init note (falling back to public collection reader):", err?.message || err);
  }

  const clientApp = getClientApps().length > 0 ? getClientApps()[0]! : initClientApp(firebaseConfig);
  const clientDb = getClientFirestore(clientApp, firebaseConfig.firestoreDatabaseId);

  const report = await collectAllImageReferences(adminDb, clientDb);

  const backupsDir = path.join(process.cwd(), "backups");
  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outFile = path.join(backupsDir, `image-urls-backup-${timestamp}.json`);
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2), "utf8");

  console.log(`Backup written successfully (read-only, zero DB writes): ${outFile}`);
  console.log("Summary:", JSON.stringify(report.summary, null, 2));
  if (!report.ordersScanSucceeded) {
    console.warn("Note on private orders collection:", report.ordersScanNote);
  }
}

runBackup()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Backup failed:", err);
    process.exit(1);
  });
