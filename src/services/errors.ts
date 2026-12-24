/**
 * One place that decides *what kind* of failure something was, so the UI never has to
 * show "Network error" for an expired session, a permission refusal or a database error.
 *
 * Inputs it understands: our own AppError, supabase-js AuthError (name/status/code),
 * PostgrestError (code/message/details), fetch TypeErrors and plain strings.
 */
export type ErrorKind = 'network' | 'auth' | 'authorization' | 'conflict' | 'validation' | 'database' | 'unknown';

export class AppError extends Error {
  constructor(public kind: ErrorKind, message: string, public cause?: unknown) {
    super(message);
    this.name = 'AppError';
  }
}

export interface Classified { kind: ErrorKind; raw: string }
interface ErrLike { message?: unknown; code?: unknown; status?: unknown; name?: unknown; kind?: unknown }

const NETWORK = /failed to fetch|fetch failed|networkerror|network request failed|network error|load failed|econnrefused|enotfound|econnreset|etimedout|timed? ?out|err_internet|err_network|socket hang up/i;
const AUTH = /\bjwt\b|invalid (refresh )?token|refresh token|session (missing|expired|not found)|auth session missing|not authenticated|sign-?in required|anonymous sign-?ins? (are )?disabled|invalid api key|no api key/i;
const AUTHZ = /not authorized|only (the )?(tournament )?owner|permission denied|row-level security|insufficient privilege|tournament is locked|forbidden/i;
const VALIDATION = /incorrect (password|owner key)|tournament code not found|event not found|must be at least|too long|reason is|is required|invalid input/i;

export function classifyError(err: unknown): Classified {
  const e: ErrLike = typeof err === 'string' ? { message: err } : (err && typeof err === 'object' ? (err as ErrLike) : {});
  const raw = String(e.message ?? (typeof err === 'string' ? err : '') ?? '');
  const code = e.code == null ? '' : String(e.code);
  const status = typeof e.status === 'number' ? e.status : Number(e.status) || 0;
  const name = String(e.name ?? '');

  if (typeof e.kind === 'string' && name === 'AppError') return { kind: e.kind as ErrorKind, raw };
  if (/version_conflict/i.test(raw)) return { kind: 'conflict', raw };
  // Network first — a retryable auth fetch error is a *network* problem, not a credentials problem.
  if (name === 'AuthRetryableFetchError' || status === 0 && /fetch/i.test(raw) || NETWORK.test(raw) || [502, 503, 504].includes(status)) return { kind: 'network', raw };
  if (code === '42501' || status === 403 || AUTHZ.test(raw)) return { kind: 'authorization', raw };
  if (['PGRST301', 'PGRST302', 'PGRST303'].includes(code) || status === 401 || name === 'AuthSessionMissingError' || AUTH.test(raw)) return { kind: 'auth', raw };
  if (VALIDATION.test(raw) || code === 'P0001') return { kind: 'validation', raw };
  if (code || /^PGRST/.test(code) || status >= 400 || /postgres|relation|column|syntax|constraint|duplicate key|violates/i.test(raw)) return { kind: 'database', raw };
  return { kind: 'unknown', raw };
}

/** Whether a failure is worth trying again without the user changing anything. */
export const isTransient = (k: ErrorKind) => k === 'network';

type Ctx = 'read' | 'write';
/** User-facing text. Server-written messages that are safe and useful (permission / validation text) pass through. */
export function describeError(err: unknown, ctx: Ctx = 'read'): string {
  const { kind, raw } = classifyError(err);
  switch (kind) {
    case 'network':
      return ctx === 'write'
        ? 'Network error — your change was not saved. Check your connection and try again.'
        : 'Network error — check your connection and try again.';
    case 'auth':
      return /anonymous sign-?ins? (are )?disabled/i.test(raw)
        ? 'Sign-in is not enabled for this deployment (anonymous sign-ins are disabled in Supabase).'
        : 'Your session could not be verified — reload the page and try again.';
    case 'authorization':
      return /^(Not authorized|Only |Tournament is locked)/i.test(raw.replace(/^P0001: /, '')) ? raw.replace(/^P0001: /, '') : 'You do not have permission to do that.';
    case 'conflict':
      return ctx === 'write'
        ? 'Someone else just updated this — the latest version has been loaded.'
        : 'Someone else just updated this — refresh and try again.';
    case 'validation':
      return raw.replace(/^P0001: /, '');
    case 'database':
      return `The server could not complete the request${raw ? ` (${raw.replace(/^P0001: /, '').slice(0, 160)})` : ''}.`;
    default:
      return raw ? raw.replace(/^P0001: /, '') : 'Something went wrong. Please try again.';
  }
}
