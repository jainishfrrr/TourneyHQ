export const norm = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');

export function parseLines(raw: string): string[] {
  return raw.split('\n').map((l) => l.trim()).filter(Boolean);
}

/** "Aarav Shah + Dev Patel" per line. Returns pairs or an error for the first bad line. */
export function parsePairLines(raw: string): { pairs: [string, string][]; error?: string } {
  const pairs: [string, string][] = [];
  for (const line of parseLines(raw)) {
    const parts = line.split(/\s*(?:\+|&|\/|,)\s*/).map((p) => p.trim()).filter(Boolean);
    if (parts.length !== 2) return { pairs: [], error: `"${line}" needs exactly two names, e.g. "Name + Name".` };
    pairs.push([parts[0], parts[1]]);
  }
  return { pairs };
}

/** Max length of the optional reason attached to an owner correction/deletion.
 *  The database enforces the same cap (migration 0005) — this client check only
 *  gives the user a friendly message before the round trip; it is not the boundary. */
export const MAX_REASON_LENGTH = 500;

/** Trims a reason; empty/whitespace-only → null (stored as "no reason"); too long → error. */
export function normalizeReason(raw?: string | null): { value: string | null; error?: string } {
  const value = (raw ?? '').trim();
  if (!value) return { value: null };
  if (value.length > MAX_REASON_LENGTH) return { value: null, error: `Reason is too long (max ${MAX_REASON_LENGTH} characters).` };
  return { value };
}

export function validateTournamentDetails(name: string, start: string, end: string): string[] {
  const errors: string[] = [];
  if (!name.trim()) errors.push('Tournament name is required.');
  if (name.trim().length > 80) errors.push('Tournament name is too long (max 80 characters).');
  if (start && end && end < start) errors.push('End date cannot be before the start date.');
  return errors;
}
