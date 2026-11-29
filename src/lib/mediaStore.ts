/**
 * Client-side IndexedDB store for large AI media assets (16:9 PNG covers & WAV TTS narration)
 * so Firestore documents stay well below the 1MB document size limit.
 */

const DB_NAME = 'rankpress_media_cache';
const STORE_NAME = 'post_media';
const DB_VERSION = 1;

export interface StoredPostMedia {
  postId: string;
  coverDataUrl?: string;
  audioDataUrl?: string;
  voiceName?: string;
  updatedAt: number;
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'postId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function savePostMedia(
  postId: string,
  partial: Partial<Omit<StoredPostMedia, 'postId' | 'updatedAt'>>
): Promise<void> {
  if (!postId || typeof indexedDB === 'undefined') return;
  const db = await openMediaDb();
  const existing = await getPostMedia(postId);
  const next: StoredPostMedia = {
    postId,
    coverDataUrl: partial.coverDataUrl ?? existing?.coverDataUrl,
    audioDataUrl: partial.audioDataUrl ?? existing?.audioDataUrl,
    voiceName: partial.voiceName ?? existing?.voiceName,
    updatedAt: Date.now(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(next);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPostMedia(postId: string): Promise<StoredPostMedia | null> {
  if (!postId || typeof indexedDB === 'undefined') return null;
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(postId);
    req.onsuccess = () => resolve((req.result as StoredPostMedia) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllPostMediaMap(): Promise<Record<string, StoredPostMedia>> {
  if (typeof indexedDB === 'undefined') return {};
  try {
    const db = await openMediaDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const map: Record<string, StoredPostMedia> = {};
        for (const item of (req.result as StoredPostMedia[]) ?? []) {
          map[item.postId] = item;
        }
        resolve(map);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return {};
  }
}
