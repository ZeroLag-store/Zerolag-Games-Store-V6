import React, { useState, useEffect } from 'react';
import {
  Database, Image, RefreshCcw, UserCheck, Terminal, Wifi, Activity, Cloud, Download, CheckCircle2, AlertTriangle
} from 'lucide-react';
import { db, auth } from '../../firebase';
import { doc, getDoc, collection, getDocs, limit, query } from 'firebase/firestore';
import {
  uploadMedia,
  deleteImageHelper,
  getStorageStatus,
  fetchImageBackupSnapshot,
  getLastUploadDiagnostics,
  StorageUploadError,
  type StorageStatusResponse,
  type UploadDiagnosticInfo,
} from '../../lib/storageHelper';
import {
  apiService,
  getLastCatalogDiagnostics,
  type CatalogDiagnosticReport,
} from '../../lib/apiService';
import { getApiBaseUrl } from '../../lib/apiBase';
import { R2_PUBLIC_URL } from '../../lib/imageUtils';
import { SafeImage } from '../SafeImage';
import { useAuth } from '../../App';

async function createValidTinyPngFile(): Promise<File> {
  // Valid 1x1 transparent PNG bytes so sharp MIME + magic-byte validation succeeds
  const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  const binary = atob(pngBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], 'r2_diagnostic_probe.png', { type: 'image/png' });
}

export default function DiagnosticsModule() {
  const { user, userRole, storeSettings } = useAuth();
  const [loading, setLoading] = useState(false);
  const [dbStatus, setDbStatus] = useState<'testing' | 'online' | 'offline'>('testing');
  const [testLog, setTestLog] = useState<string[]>([]);

  // Cloudflare R2 diagnostics state
  const [auditRunning, setAuditRunning] = useState(false);
  const [r2Status, setR2Status] = useState<StorageStatusResponse | null>(null);
  const [r2StatusError, setR2StatusError] = useState<string>('');
  const [backupDownloading, setBackupDownloading] = useState(false);
  const [backupSummary, setBackupSummary] = useState<any>(null);

  const [catalogDiag, setCatalogDiag] = useState<CatalogDiagnosticReport | null>(null);
  const [uploadDiag, setUploadDiag] = useState<UploadDiagnosticInfo | null>(null);
  const [apiHealthInfo, setApiHealthInfo] = useState<{ ok: boolean; detail: string } | null>(null);

  const [r2TestResult, setR2TestResult] = useState<{
    testStatus: 'Pending' | 'PASS' | 'FAIL';
    returnedUrl: string;
    cleanupStatus: string;
    rawResponse: string;
  }>({
    testStatus: 'Pending',
    returnedUrl: '',
    cleanupStatus: 'Not started',
    rawResponse: 'No live upload challenge executed yet. Click "Run R2 Upload Test" to verify credentials and WebP conversion.'
  });

  const addLog = (msg: string) => {
    setTestLog(prev => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev].slice(0, 30));
  };

  const refreshR2Status = async () => {
    try {
      const status = await getStorageStatus();
      setR2Status(status);
      setR2StatusError('');
      addLog(
        status.configured
          ? `OK: Cloudflare R2 configured (bucket=${status.bucketName}, publicUrl=${status.publicUrl})`
          : `WARN: Cloudflare R2 missing env vars: ${status.missingEnvVars.join(', ')}`
      );
    } catch (err: any) {
      setR2StatusError(err?.message || 'Unable to query /api/admin/storage/status');
      addLog(`WARN: R2 status check note -> ${err?.message || err}`);
    }
  };

  const runStorageDiagnostics = async () => {
    setAuditRunning(true);
    addLog('[R2 AUDIT] Querying server R2 configuration status...');
    await refreshR2Status();

    addLog('[R2 AUDIT] Generating valid 1x1 PNG probe and sending authenticated upload to /api/admin/storage/upload (folder=misc)...');
    try {
      const probeFile = await createValidTinyPngFile();
      const uploadRes = await uploadMedia(probeFile, undefined, { folder: 'misc' });
      addLog(`[R2 AUDIT] PASS - WebP uploaded to R2: ${uploadRes.url} (${uploadRes.size || 0} bytes)`);

      let cleanupStatus = 'Cleaning up test probe...';
      try {
        await deleteImageHelper(uploadRes.url);
        cleanupStatus = 'Probe deleted cleanly after verification';
        addLog('[R2 AUDIT] Cleanup succeeded (test probe deleted from R2).');
      } catch (cleanupErr: any) {
        cleanupStatus = `Probe uploaded; manual cleanup note: ${cleanupErr?.message || cleanupErr}`;
      }

      setUploadDiag(getLastUploadDiagnostics());
      setR2TestResult({
        testStatus: 'PASS',
        returnedUrl: uploadRes.url,
        cleanupStatus,
        rawResponse: JSON.stringify(uploadRes, null, 2)
      });
    } catch (err: any) {
      const msg = err?.message || String(err);
      const latestUpload = getLastUploadDiagnostics();
      setUploadDiag(latestUpload);
      const diagnosticPayload =
        err instanceof StorageUploadError
          ? JSON.stringify(
              {
                error: err.message,
                status: err.status,
                method: err.method,
                endpoint: err.endpoint,
                stage: err.stage,
                reachedServer: err.reachedServer,
              },
              null,
              2
            )
          : msg;
      addLog(`[R2 AUDIT] FAIL - ${msg}`);
      setR2TestResult({
        testStatus: 'FAIL',
        returnedUrl: '',
        cleanupStatus: 'Skipped (upload did not succeed)',
        rawResponse: diagnosticPayload
      });
    } finally {
      setAuditRunning(false);
    }
  };

  const handleDownloadBackup = async () => {
    setBackupDownloading(true);
    addLog('[BACKUP] Generating non-destructive read-only Firestore image audit snapshot...');
    try {
      const snapshot = await fetchImageBackupSnapshot();
      setBackupSummary(snapshot.summary || null);

      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `zerolag-image-backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      addLog(`[BACKUP] Snapshot downloaded (${snapshot.summary?.totalReferences || 0} URL references).`);
    } catch (err: any) {
      addLog(`ERROR: Backup export failed -> ${err?.message || err}`);
    } finally {
      setBackupDownloading(false);
    }
  };

  const runDiagnostics = async () => {
    setLoading(true);
    addLog('Initializing active sandbox diagnostic sweeps...');
    try {
      const docRef = doc(db, 'settings', 'store');
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        setDbStatus('online');
        addLog("OK: Connected to Cloud Firestore 'settings/store'. DB response successful.");
      } else {
        setDbStatus('online');
        addLog("WARN: Firestore is online, but 'settings/store' document does not exist yet.");
      }

      addLog('Executing collections tally scanning...');
      const pSnap = await getDocs(query(collection(db, 'products'), limit(1)));
      const aSnap = await getDocs(query(collection(db, 'accounts'), limit(1)));
      const oSnap = await getDocs(query(collection(db, 'orders'), limit(1)));
      const lSnap = await getDocs(query(collection(db, 'activity_logs'), limit(1)));

      addLog(`Status: Collection 'products' responsive (has docs: ${!pSnap.empty})`);
      addLog(`Status: Collection 'accounts' responsive (has docs: ${!aSnap.empty})`);
      addLog(`Status: Collection 'orders' responsive (has docs: ${!oSnap.empty})`);
      addLog(`Status: Collection 'activity_logs' responsive (has docs: ${!lSnap.empty})`);
      addLog(`Current Authentication UID: ${auth.currentUser?.uid || 'NONE'}`);
      addLog(`Assigned Role Resolver: ${userRole || 'CUSTOMER'}`);

      await refreshR2Status();

      try {
        const health = await apiService.checkHealth();
        setApiHealthInfo({
          ok: true,
          detail: `OK (${health?.storageProvider || 'r2'} / env=${health?.env || 'prod'})`,
        });
        addLog(`OK: Backend /api/health reachable (storage=${health?.storageProvider || 'r2'})`);
      } catch (healthErr: any) {
        setApiHealthInfo({
          ok: false,
          detail: healthErr?.message || 'Backend /api/health unreachable on active origin',
        });
        addLog(`WARN: Backend /api/health probe -> ${healthErr?.message || healthErr}`);
      }

      try {
        const catalogList = await apiService.getCatalogProducts();
        const diag = getLastCatalogDiagnostics();
        setCatalogDiag(diag);
        addLog(
          `OK: Public storefront catalog resolved ${catalogList.length} published products via ${diag?.source || 'unknown'}`
        );
      } catch (catErr: any) {
        const diag = getLastCatalogDiagnostics();
        setCatalogDiag(diag);
        addLog(`ERROR: Public catalog probe failed -> ${catErr?.message || catErr}`);
      }
      setUploadDiag(getLastUploadDiagnostics());
    } catch (err: any) {
      setDbStatus('offline');
      addLog(`FATAL ERROR: Connection sweep failed -> ${err?.message || err}`);
      console.error(err);
    } finally {
      setLoading(false);
      addLog('Active system diagnostic sweeps finalized.');
    }
  };

  useEffect(() => {
    runDiagnostics();
  }, []);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="relative p-5 sm:p-8 bg-[#151619] rounded-2xl sm:rounded-[2.5rem] border border-white/5 overflow-hidden animate-fade-in">
        <div className="relative z-10 space-y-2">
          <span className="inline-block px-3 py-1 bg-[#00F0FF]/10 text-[#00F0FF] rounded-full text-[9px] font-black uppercase tracking-widest font-mono">
            SYSENG CONSOLE
          </span>
          <h2 className="text-xl sm:text-2xl font-black uppercase tracking-normal text-white">
            Branding, R2 Storage & Database Diagnostics
          </h2>
          <p className="text-xs text-gray-400 font-semibold uppercase leading-relaxed max-w-xl">
            Realtime security, Cloudflare R2 media storage readiness, non-destructive URL backup, and Firestore validation dashboard.
          </p>
        </div>
        <div className="absolute top-0 ltr:right-0 rtl:left-0 p-8 text-white/5 pointer-events-none">
          <Activity size={180} />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        {/* Status Indicators Card */}
        <div className="p-5 sm:p-8 bg-[#151619] rounded-2xl sm:rounded-[2.5rem] border border-white/5 space-y-6">
          <h3 className="text-xs font-black uppercase tracking-widest text-[#00F0FF] flex items-center gap-2 border-b border-white/5 pb-4">
            <Wifi size={14} /> LIVE SERVER MONITOR
          </h3>

          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 p-3.5 sm:p-4 bg-white/[0.01] border border-white/5 rounded-2xl min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 font-mono flex items-center gap-2 min-w-0">
                <Database size={12} className="text-[#00F0FF] shrink-0" /> <span className="truncate">CLOUD FIRESTORE STATUS</span>
              </span>
              <span className={`px-2 py-0.5 rounded text-[8px] font-black font-mono uppercase shrink-0 ${
                dbStatus === 'online' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                dbStatus === 'offline' ? 'bg-red-500/10 text-red-400 border border-red-500/20' : 'bg-gray-500/10 text-gray-400 border border-gray-500/20'
              }`}>
                {dbStatus}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 p-3.5 sm:p-4 bg-white/[0.01] border border-white/5 rounded-2xl min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 font-mono flex items-center gap-2 min-w-0">
                <UserCheck size={12} className="text-[#00F0FF] shrink-0" /> <span className="truncate">SYSTEM ROLE RESOLVER</span>
              </span>
              <span className="px-2 py-0.5 bg-purple-500/10 text-purple-400 border border-purple-500/20 rounded text-[8px] font-black font-mono uppercase shrink-0">
                {userRole}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 p-3.5 sm:p-4 bg-white/[0.01] border border-white/5 rounded-2xl min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 font-mono flex items-center gap-2 min-w-0">
                <UserCheck size={12} className="text-[#00F0FF] shrink-0" /> <span className="truncate">AUTH UID RECORD</span>
              </span>
              <span className="text-[10px] font-mono text-gray-300 font-bold max-w-[130px] sm:max-w-[160px] truncate">
                {user?.uid || 'COULD NOT DETECT'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 p-3.5 sm:p-4 bg-white/[0.01] border border-white/5 rounded-2xl min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 font-mono flex items-center gap-2 min-w-0">
                <UserCheck size={12} className="text-[#00F0FF] shrink-0" /> <span className="truncate">AUTHENTICATED EMAIL</span>
              </span>
              <span className="text-[10px] font-mono text-gray-300 font-bold max-w-[130px] sm:max-w-[160px] truncate">
                {user?.email || 'N/A'}
              </span>
            </div>
          </div>
        </div>

        {/* Branding URL Configuration */}
        <div className="p-5 sm:p-8 bg-[#151619] rounded-2xl sm:rounded-[2.5rem] border border-white/5 space-y-6">
          <h3 className="text-xs font-black uppercase tracking-widest text-[#6C5CE7] flex items-center gap-2 border-b border-white/5 pb-4">
            <Image size={14} /> ACTIVE BRANDING URLS
          </h3>

          <div className="space-y-4">
            <div className="space-y-1">
              <span className="text-[9px] font-black uppercase tracking-wider text-gray-500 font-mono block">STORE LOGO RESOURCE LINK</span>
              <div className="p-3 bg-black/40 border border-white/5 rounded-xl flex items-center justify-between gap-2 overflow-hidden">
                <span className="text-[8px] font-mono font-bold text-gray-400 truncate max-w-[200px]">
                  {storeSettings?.logoUrl || 'UNDEFINED (SVG FALLBACK ACTIVE)'}
                </span>
                {storeSettings?.logoUrl && (
                  <SafeImage src={storeSettings.logoUrl} alt="Logo" className="w-6 h-6 object-contain rounded border border-white/15 shrink-0" compact />
                )}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[9px] font-black uppercase tracking-wider text-gray-500 font-mono block">STORE FAVICON RESOURCE LINK</span>
              <div className="p-3 bg-black/40 border border-white/5 rounded-xl flex items-center justify-between gap-2 overflow-hidden">
                <span className="text-[8px] font-mono font-bold text-gray-400 truncate max-w-[200px]">
                  {storeSettings?.faviconUrl || 'UNDEFINED (DEFAULT ICON ACTIVE)'}
                </span>
                {storeSettings?.faviconUrl && (
                  <SafeImage src={storeSettings.faviconUrl} alt="Favicon" className="w-6 h-6 object-contain rounded border border-white/15 shrink-0" compact />
                )}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[9px] font-black uppercase tracking-wider text-gray-500 font-mono block">HERO JUMBO HEADER BANNER LINK</span>
              <div className="p-3 bg-black/40 border border-white/5 rounded-xl flex items-center justify-between gap-2 overflow-hidden">
                <span className="text-[8px] font-mono font-bold text-gray-400 truncate max-w-[200px]">
                  {storeSettings?.heroBannerUrl || 'UNDEFINED (STATIC HOMEPAGE FALLBACK)'}
                </span>
                {storeSettings?.heroBannerUrl && (
                  <SafeImage src={storeSettings.heroBannerUrl} alt="Hero Banner" className="w-10 h-6 object-cover rounded border border-white/15 shrink-0" compact />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Cloudflare R2 Object Storage Audit Console */}
      <div className="p-5 sm:p-8 bg-[#151619] rounded-2xl sm:rounded-[2.5rem] border border-white/5 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 pb-4">
          <h3 className="text-xs font-black uppercase tracking-widest text-[#00F0FF] flex items-center gap-2">
            <Cloud size={14} className="text-[#00F0FF]" /> CLOUDFLARE R2 MEDIA STORAGE AUDIT
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadBackup}
              disabled={backupDownloading}
              className="px-3 py-1.5 bg-white/5 text-gray-200 hover:bg-white/10 border border-white/10 rounded-lg font-mono text-[9px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
            >
              <Download size={11} />
              {backupDownloading ? 'EXPORTING BACKUP...' : 'BACKUP IMAGE URLS (JSON)'}
            </button>
            <button
              type="button"
              onClick={runStorageDiagnostics}
              disabled={auditRunning}
              className="px-3 py-1.5 bg-[#00F0FF]/10 text-[#00F0FF] hover:bg-[#00F0FF]/25 border border-[#00F0FF]/20 rounded-lg font-mono text-[9px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
            >
              <RefreshCcw size={10} className={auditRunning ? 'animate-spin' : ''} />
              {auditRunning ? 'RUNNING R2 UPLOAD TEST...' : 'RUN R2 UPLOAD TEST'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Server R2 Readiness Checklist */}
          <div className="space-y-3">
            <h4 className="text-[10px] font-black uppercase tracking-widest text-gray-400 font-mono">
              Server R2 Configuration Checklist
            </h4>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 p-3.5 bg-black/40 border border-white/5 rounded-xl min-w-0">
                <span className="text-[9px] font-bold uppercase tracking-wider text-gray-400 font-mono truncate">R2 Credentials Status</span>
                <span className={`px-2 py-0.5 rounded text-[8px] font-black font-mono uppercase border shrink-0 ${
                  r2Status?.configured
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                    : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                }`}>
                  {r2Status?.configured ? 'CONFIGURED' : r2StatusError ? 'UNREACHABLE' : 'NEEDS ENV VARS'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 p-3.5 bg-black/40 border border-white/5 rounded-xl min-w-0">
                <span className="text-[9px] font-bold uppercase tracking-wider text-gray-400 font-mono truncate">Target Bucket</span>
                <span className="text-[9px] font-bold font-mono text-[#00F0FF] shrink-0">
                  {r2Status?.bucketName || 'zerolag-images'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 p-3.5 bg-black/40 border border-white/5 rounded-xl min-w-0">
                <span className="text-[9px] font-bold uppercase tracking-wider text-gray-400 font-mono shrink-0">Public CDN Domain</span>
                <span className="text-[9px] font-bold font-mono text-indigo-400 truncate max-w-[150px] sm:max-w-[200px]">
                  {r2Status?.publicUrl || R2_PUBLIC_URL}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 p-3.5 bg-black/40 border border-white/5 rounded-xl min-w-0">
                <span className="text-[9px] font-bold uppercase tracking-wider text-gray-400 font-mono truncate">Sharp WebP Compression</span>
                <span className="text-[9px] font-bold font-mono text-emerald-400 shrink-0">
                  {r2Status?.webpOptimization ? 'ENABLED (QUALITY 84)' : 'READY'}
                </span>
              </div>

              {r2Status && !r2Status.configured && r2Status.missingEnvVars.length > 0 && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-start gap-2 text-[9px] font-mono text-amber-300">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                  <span>Missing server env vars: {r2Status.missingEnvVars.join(', ')}</span>
                </div>
              )}
            </div>
          </div>

          {/* Live Upload Test & Backup Summary */}
          <div className="space-y-3">
            <h4 className="text-[10px] font-black uppercase tracking-widest text-gray-400 font-mono">
              Authenticated Upload & Cleanup Verification
            </h4>
            <div className="p-4 bg-black/60 border border-white/5 rounded-xl flex items-center justify-between">
              <span className="font-mono text-[9px] text-gray-400">R2 Upload Challenge Result:</span>
              <span className={`px-2 py-1 rounded font-mono font-black text-[9px] uppercase tracking-wider ${
                r2TestResult.testStatus === 'PASS' ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20' :
                r2TestResult.testStatus === 'FAIL' ? 'bg-red-500/15 text-red-400 border border-red-500/20' :
                'bg-gray-500/15 text-gray-400 border border-gray-500/20'
              }`}>
                {r2TestResult.testStatus}
              </span>
            </div>

            {r2TestResult.returnedUrl && (
              <div className="p-3 bg-emerald-950/15 border border-emerald-500/20 rounded-xl space-y-1">
                <span className="text-emerald-400 font-black text-[9px] uppercase flex items-center gap-1">
                  <CheckCircle2 size={12} /> WebP Object Stored & Verified:
                </span>
                <div className="text-[#00F0FF] font-mono text-[9px] break-all">{r2TestResult.returnedUrl}</div>
                <div className="text-gray-400 font-mono text-[8px]">{r2TestResult.cleanupStatus}</div>
              </div>
            )}

            <div className="p-4 bg-black/60 border border-white/5 rounded-xl max-h-[140px] overflow-y-auto">
              <pre className="font-mono text-[8px] text-gray-300 whitespace-pre-wrap break-all leading-normal">
                {r2TestResult.rawResponse}
              </pre>
            </div>

            {backupSummary && (
              <div className="p-3 bg-[#00F0FF]/5 border border-[#00F0FF]/20 rounded-xl text-[9px] font-mono text-gray-300 grid grid-cols-2 gap-1">
                <span>Products Total: <strong className="text-white">{backupSummary.productsTotal}</strong></span>
                <span>On R2: <strong className="text-emerald-400">{backupSummary.productsOnR2}</strong></span>
                <span>Old Cloudinary/Ext: <strong className="text-amber-400">{backupSummary.productsOnCloudinary}</strong></span>
                <span>Missing Image: <strong className="text-red-400">{backupSummary.productsMissingImage}</strong></span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Storefront Catalog & Production API Routing Probe */}
      <div className="p-5 sm:p-8 bg-[#151619] rounded-2xl sm:rounded-[2.5rem] border border-white/5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 pb-4">
          <h3 className="text-xs font-black uppercase tracking-widest text-indigo-400 flex items-center gap-2">
            <Wifi size={14} /> STOREFRONT CATALOG & API ROUTING PROBE
          </h3>
          <span className="text-[9px] font-mono text-gray-400">
            API Origin: <strong className="text-white">{getApiBaseUrl() || 'Same-Origin (/api/*)'}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 p-3.5 bg-black/40 border border-white/5 rounded-xl">
              <span className="text-[9px] font-bold uppercase tracking-wider text-gray-400 font-mono">Backend /api/health</span>
              <span className={`px-2 py-0.5 rounded text-[8px] font-black font-mono uppercase border ${
                apiHealthInfo?.ok
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                  : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
              }`}>
                {apiHealthInfo?.ok ? 'ONLINE' : 'FALLBACK MODE'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 p-3.5 bg-black/40 border border-white/5 rounded-xl">
              <span className="text-[9px] font-bold uppercase tracking-wider text-gray-400 font-mono">Catalog Source Resolved</span>
              <span className={`px-2 py-0.5 rounded text-[8px] font-black font-mono uppercase border ${
                catalogDiag?.source === 'api'
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                  : catalogDiag?.source === 'firestore-fallback'
                    ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/20'
                    : 'bg-red-500/10 text-red-400 border-red-500/20'
              }`}>
                {catalogDiag?.source || 'PENDING'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 p-3.5 bg-black/40 border border-white/5 rounded-xl">
              <span className="text-[9px] font-bold uppercase tracking-wider text-gray-400 font-mono">Public Catalog Docs</span>
              <span className="text-[9px] font-mono font-bold text-white">
                {catalogDiag ? `${catalogDiag.publishedCount} visible / ${catalogDiag.returnedDocCount} total (${catalogDiag.excludedCount} hidden)` : 'N/A'}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 p-3.5 bg-black/40 border border-white/5 rounded-xl">
              <span className="text-[9px] font-bold uppercase tracking-wider text-gray-400 font-mono">Firebase Project</span>
              <span className="text-[9px] font-mono font-bold text-gray-300 truncate max-w-[180px]">
                {catalogDiag?.projectId || 'gen-lang-client-0771735930'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 p-3.5 bg-black/40 border border-white/5 rounded-xl">
              <span className="text-[9px] font-bold uppercase tracking-wider text-gray-400 font-mono">Firestore Database ID</span>
              <span className="text-[9px] font-mono font-bold text-gray-300 truncate max-w-[180px]">
                {catalogDiag?.databaseId || '(default)'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 p-3.5 bg-black/40 border border-white/5 rounded-xl">
              <span className="text-[9px] font-bold uppercase tracking-wider text-gray-400 font-mono">Last Upload Trace</span>
              <span className="text-[9px] font-mono font-bold text-gray-300 truncate max-w-[200px]">
                {uploadDiag
                  ? `${uploadDiag.method} HTTP ${uploadDiag.status} (${uploadDiag.stage})`
                  : 'No upload executed this session'}
              </span>
            </div>
          </div>
        </div>

        {apiHealthInfo && !apiHealthInfo.ok && (
          <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-[9px] font-mono text-amber-300 leading-relaxed">
            API Routing Note: {apiHealthInfo.detail}. Public catalog browsing still works via Firestore Direct Fallback, while Admin R2 uploads require /api/* serverless functions (Cloudflare Pages Functions / Vercel API) or Express server.ts behind Cloudflare.
          </div>
        )}
      </div>

      {/* Live System Logs Console */}
      <div className="p-5 sm:p-8 bg-[#151619] rounded-2xl sm:rounded-[2.5rem] border border-white/5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 pb-4">
          <h3 className="text-xs font-black uppercase tracking-widest text-emerald-400 flex items-center gap-2">
            <Terminal size={14} /> LIVE SYSTEM DIAGNOSTICS CONSOLE
          </h3>
          <button
            type="button"
            onClick={runDiagnostics}
            disabled={loading}
            className="p-2 bg-white/5 hover:bg-white/10 rounded-lg text-white font-mono text-[9px] uppercase tracking-wider flex items-center gap-1 cursor-pointer"
          >
            <RefreshCcw size={10} className={loading ? 'animate-spin' : ''} /> RE-RUN ASSESSMENT
          </button>
        </div>

        <div className="p-4 sm:p-5 bg-black/90 rounded-2xl border border-white/5 font-mono text-[9px] text-gray-400 h-48 overflow-y-auto space-y-1 scrollbar-thin">
          {testLog.length > 0 ? (
            testLog.map((log, i) => (
              <div key={i} className={`flex items-start gap-2 ${log.includes('OK:') || log.includes('PASS') ? 'text-emerald-400' : log.includes('ERROR:') || log.includes('FAIL') ? 'text-red-400' : 'text-gray-300'}`}>
                <span className="break-all">{log}</span>
              </div>
            ))
          ) : (
            <div className="text-gray-500 italic">No logs tracked. Run the diagnostics panel sweep.</div>
          )}
        </div>
      </div>
    </div>
  );
}
