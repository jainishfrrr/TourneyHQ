import type { Tournament } from '@/types/tournament';
import { SCHEMA_VERSION } from '@/types/tournament';
import { migrateV1Tournament } from './migrationService';
import { supabaseEnabled } from './supabaseClient';
import { cloudStore } from './cloudStore';
import type { PersistOptions } from './cloudStore';

export interface DeleteResult { ok: boolean; error?: string }

/**
 * The ONLY module the rest of the app touches for persistence. Its public
 * shape hasn't changed since the localStorage-only version — every other
 * service (tournamentService, eventService, drawService, matchService,
 * teamEventService) and every hook still calls these methods exactly as
 * before. What changed is what's behind them:
 *
 *  - No VITE_SUPABASE_URL/ANON_KEY configured → OFFLINE mode: the original
 *    localStorage-backed store, single browser, single device. This is
 *    also what the existing test suite runs against.
 *  - Configured → ONLINE mode: reads/writes go through cloudStore, which
 *    mirrors Supabase into an in-memory cache (see cloudStore.ts for the
 *    realtime + optimistic-concurrency details). getAllTournaments() and
 *    getTournament() read that cache synchronously; hydrateList()/
 *    hydrateTournament() (called from the hooks) are what actually goes
 *    to the network and populates it.
 */

const KEY = 'tourneyhq:tournaments:v2';
const V1_KEY = 'tourneyhq:tournaments:v1';
const MIGRATED_FLAG = 'tourneyhq:v1-migrated';

type Store = Record<string, Tournament>;

function safeGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch (err) { console.error('Storage read failed', err); return null; }
}
function readStore(): Store {
  const raw = safeGet(KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Store;
    const out: Store = {};
    for (const [id, t] of Object.entries(parsed)) if (t && t.schemaVersion === SCHEMA_VERSION) out[id] = t;
    return out;
  } catch (err) { console.error('Storage data is corrupt', err); return {}; }
}
function writeStore(store: Store): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(store)); return true; } catch (err) { console.error('Storage write failed', err); return false; }
}

/** One-time, non-destructive import of v1 tournaments (offline mode only). */
function migrateIfNeeded(): void {
  if (safeGet(MIGRATED_FLAG)) return;
  const raw = safeGet(V1_KEY);
  try {
    if (raw) {
      const v1 = JSON.parse(raw) as Record<string, unknown>;
      const store = readStore();
      for (const t of Object.values(v1) as Record<string, unknown>[]) {
        const id = t.id as string;
        if (id && !store[id]) {
          try { store[id] = migrateV1Tournament(t); } catch (err) { console.error('Could not migrate tournament', id, err); }
        }
      }
      if (!writeStore(store)) return;
    }
    localStorage.setItem(MIGRATED_FLAG, new Date().toISOString());
  } catch (err) { console.error('Migration failed', err); }
}

export const storageService = {
  /** Cloud mode only: pulls "my tournaments" (this session's memberships) from Supabase into the cache. No-op offline. */
  hydrateList(): Promise<void> {
    return supabaseEnabled ? cloudStore.hydrateList() : Promise.resolve();
  },

  /** Cloud mode only: pulls one tournament + its events from Supabase and subscribes to live updates. No-op offline. */
  hydrateTournament(id: string): Promise<void> {
    return supabaseEnabled ? cloudStore.hydrateOne(id).then(() => undefined) : Promise.resolve();
  },

  /** Fires when a background sync fails or a write loses an optimistic-concurrency race. Cloud mode only. */
  onSyncError(fn: (message: string) => void): () => void {
    return supabaseEnabled ? cloudStore.onSyncError(fn) : () => {};
  },

  /** Re-renders whenever the cloud cache changes (including realtime pushes from other devices). Cloud mode only. */
  subscribe(fn: () => void): () => void {
    return supabaseEnabled ? cloudStore.subscribe(fn) : () => {};
  },

  getAllTournaments(): Tournament[] {
    if (supabaseEnabled) return cloudStore.getAllCached();
    migrateIfNeeded();
    return Object.values(readStore()).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  },

  getTournament(id: string): Tournament | null {
    if (supabaseEnabled) return cloudStore.getCached(id);
    migrateIfNeeded();
    return readStore()[id] ?? null;
  },

  /** Offline-only: seeds a fully-formed Tournament object directly (used for local demo data / tests). */
  createTournament(t: Tournament): boolean {
    if (supabaseEnabled) return false; // online creation goes through accessService.createTournament (needs a password)
    migrateIfNeeded();
    const store = readStore();
    store[t.id] = t;
    return writeStore(store);
  },

  updateTournament(t: Tournament, opts?: PersistOptions): boolean {
    if (supabaseEnabled) {
      cloudStore.persist(t, opts); // optimistic + async network write; failures surface via onSyncError
      return true;
    }
    const store = readStore();
    if (!store[t.id]) return false;
    store[t.id] = { ...t, updatedAt: new Date().toISOString() };
    return writeStore(store);
  },

  /** Cloud mode resolves only after the server confirms the deletion (see cloudStore.remove);
   *  offline mode deletes from local storage synchronously. */
  async deleteTournament(id: string, reason?: string): Promise<DeleteResult> {
    if (supabaseEnabled) return cloudStore.remove(id, reason);
    const store = readStore();
    delete store[id];
    return writeStore(store) ? { ok: true } : { ok: false, error: 'Could not update browser storage.' };
  },

  seedDemoData(t: Tournament): boolean {
    if (supabaseEnabled) return false; // demo data is an offline-mode convenience only
    const store = readStore();
    if (store[t.id]) return true;
    store[t.id] = t;
    return writeStore(store);
  },

  /** Offline-only utilities — see GlobalSettings, which hides these in cloud mode. */
  exportAll(): string {
    return JSON.stringify({ schemaVersion: SCHEMA_VERSION, tournaments: Object.values(readStore()) }, null, 2);
  },
  clearAll(): boolean {
    return writeStore({});
  },
};
