import { attachCaseLocation, createCase, uploadEvidence } from "../api";

export type OfflinePhotoPhase = "before" | "during" | "after";

export interface OfflineDraftPhoto {
  id: string;
  name: string;
  type: string;
  phase: OfflinePhotoPhase;
  blob: Blob;
  uploaded: boolean;
}

export interface QuickReportDraft {
  id: string;
  kind: "quick_report";
  createdAt: string;
  status: "pending" | "uploading" | "failed";
  lastError?: string;
  createdCaseId?: string;
  locationAttached?: boolean;
  payload: {
    description: string;
    trade_id: string | null;
    symptom_id: string | null;
    priority: string;
    reporter_party_id: string;
    location_id?: string;
    location_code?: string;
    location_detail: string | null;
    locationLabel?: string;
  };
  photos: OfflineDraftPhoto[];
}

export interface PhotoUploadDraft {
  id: string;
  kind: "photo_upload";
  createdAt: string;
  status: "pending" | "uploading" | "failed";
  lastError?: string;
  caseId: string;
  caseNo: string;
  phase: OfflinePhotoPhase;
  caption?: string;
  fileName: string;
  fileType: string;
  blob: Blob;
}

export type OfflineDraft = QuickReportDraft | PhotoUploadDraft;

const DB_NAME = "eng_offline_drafts_v1";
const STORE_NAME = "drafts";
const CHANGE_EVENT = "eng-offline-drafts-changed";

function notifyDraftChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("此瀏覽器不支援 IndexedDB 離線儲存"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("開啟離線草稿資料庫失敗"));
  });
}

export async function listOfflineDrafts(): Promise<OfflineDraft[]> {
  try {
    const db = await openDb();
    return await new Promise<OfflineDraft[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const list = (req.result as OfflineDraft[]) ?? [];
        list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveOfflineDraft(draft: OfflineDraft): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(draft);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  notifyDraftChange();
}

export async function deleteOfflineDraft(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  notifyDraftChange();
}

export function subscribeOfflineDrafts(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHANGE_EVENT, cb);
  return () => window.removeEventListener(CHANGE_EVENT, cb);
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /failed to fetch|networkerror|load failed|network request failed/i.test(msg);
}

export async function compressImageForDraft(
  file: File,
  maxDim = 1600,
  quality = 0.82,
): Promise<{ blob: Blob; type: string; name: string }> {
  try {
    if (!file.type.startsWith("image/") || typeof createImageBitmap !== "function") {
      return { blob: file, type: file.type || "image/jpeg", name: file.name };
    }
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return { blob: file, type: file.type || "image/jpeg", name: file.name };
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const compressed = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", quality),
    );
    if (!compressed || compressed.size >= file.size) {
      return { blob: file, type: file.type || "image/jpeg", name: file.name };
    }
    const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";
    return { blob: compressed, type: "image/jpeg", name: `${baseName}.jpg` };
  } catch {
    return { blob: file, type: file.type || "image/jpeg", name: file.name };
  }
}

export async function syncOfflineDraft(
  draft: OfflineDraft,
  onProgress?: (msg: string) => void,
): Promise<{ caseId: string }> {
  const working: OfflineDraft = { ...draft, status: "uploading", lastError: undefined };
  await saveOfflineDraft(working);

  try {
    if (working.kind === "quick_report") {
      let caseId = working.createdCaseId;
      if (!caseId) {
        onProgress?.("建立案件中...");
        const { locationLabel: _ignored, ...apiPayload } = working.payload;
        const r = await createCase(
          { ...apiPayload, status: "new" },
          { idempotencyKey: `draft_${working.id}` },
        );
        caseId = r.data.id;
        working.createdCaseId = caseId;
        await saveOfflineDraft(working);
      }

      if (working.payload.location_id && !working.locationAttached) {
        onProgress?.("綁定區域中...");
        await attachCaseLocation(caseId, {
          location_id: working.payload.location_id,
          is_primary: true,
        });
        working.locationAttached = true;
        await saveOfflineDraft(working);
      }

      const total = working.photos.length;
      for (let i = 0; i < total; i++) {
        const photo = working.photos[i];
        if (photo.uploaded) continue;
        onProgress?.(`上傳照片 ${i + 1}/${total}...`);
        const file = new File([photo.blob], photo.name, { type: photo.type });
        await uploadEvidence({ caseId, file, phase: photo.phase });
        photo.uploaded = true;
        await saveOfflineDraft(working);
      }

      await deleteOfflineDraft(working.id);
      return { caseId };
    }

    onProgress?.("上傳照片中...");
    const file = new File([working.blob], working.fileName, { type: working.fileType });
    await uploadEvidence({
      caseId: working.caseId,
      file,
      phase: working.phase,
      caption: working.caption,
    });
    await deleteOfflineDraft(working.id);
    return { caseId: working.caseId };
  } catch (err) {
    working.status = "failed";
    working.lastError = err instanceof Error ? err.message : String(err);
    await saveOfflineDraft(working);
    throw err;
  }
}
