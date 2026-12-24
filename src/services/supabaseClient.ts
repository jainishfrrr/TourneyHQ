import { createClient } from '@supabase/supabase-js';

// `import.meta.env` only exists under Vite/Vitest — guard it so plain
// Node/tsx scripts (e.g. scripts/verify.ts) can still import anything that
// transitively pulls this module in, and simply run in offline mode.
const env: Record<string, string | undefined> =
  (typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, string | undefined> }).env) || {};

const url = env.VITE_SUPABASE_URL;
const anonKey = env.VITE_SUPABASE_ANON_KEY;

/** True when Supabase is actually configured. Everything falls back to a
 *  local (single-device) store when it isn't, so the app never crashes on
 *  a machine without the two env vars set — see storageService.ts. */
export const supabaseEnabled = !!url && !!anonKey;

export const supabase = supabaseEnabled
  ? createClient(url!, anonKey!, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;
