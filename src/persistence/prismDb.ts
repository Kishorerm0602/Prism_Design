import { openDB, IDBPDatabase } from 'idb';
import { PrismDocumentState } from '@/src/engine/types';

const DB_NAME = 'prism_canvas_db';
const DB_VERSION = 1;
const STORE_NAME = 'workspace';
const DOC_KEY = 'default';
const FALLBACK_KEY = 'prism_workspace_fallback_v1';

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDB(): Promise<IDBPDatabase> | null {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return null;
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      },
    }).catch(() => {
      dbPromise = null;
      throw new Error('IndexedDB unavailable');
    });
  }
  return dbPromise;
}

export async function loadPrismState(): Promise<PrismDocumentState | null> {
  try {
    const db = getDB();
    if (!db) throw new Error('No IDB');
    const conn = await db;
    const saved = (await conn.get(STORE_NAME, DOC_KEY)) as PrismDocumentState | undefined;
    if (saved && Array.isArray(saved.shapes) && saved.viewport) {
      return saved;
    }
    return null;
  } catch {
    try {
      const raw = localStorage.getItem(FALLBACK_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as PrismDocumentState;
      return Array.isArray(parsed.shapes) && parsed.viewport ? parsed : null;
    } catch {
      return null;
    }
  }
}

export async function savePrismState(state: PrismDocumentState): Promise<void> {
  try {
    const db = getDB();
    if (!db) throw new Error('No IDB');
    const conn = await db;
    await conn.put(STORE_NAME, state, DOC_KEY);
  } catch {
    try {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(state));
    } catch {
      // Quota exceeded — degrade silently without breaking drawing loop
    }
  }
}
