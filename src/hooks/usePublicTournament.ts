import { useEffect, useState } from 'react';
import { accessService } from '@/services/authService';
import { supabaseEnabled } from '@/services/supabaseClient';
import { useTournament } from './useTournaments';
import type { Tournament } from '@/types/tournament';

/**
 * Public, read-only access to a tournament by its share code. Resolves the
 * code to an id via accessService.resolveCode() (no password), then
 * delegates entirely to the existing useTournament(id) hook — the exact
 * same live cache + Realtime subscription the authenticated views use.
 * No new fetching logic, and no update/updateEvent exposed: read-only
 * by construction.
 */
export function usePublicTournament(code: string | undefined): {
  tournament: Tournament | null | undefined;
  loading: boolean;
  error: string | null;
} {
  const [id, setId] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setId(undefined);
    setError(null);
    if (!code) { setId(null); return; }
    if (!supabaseEnabled) { setError('Cloud sync is not configured for this deployment.'); setId(null); return; }
    let cancelled = false;
    accessService.resolveCode(code).then((r) => {
      if (cancelled) return;
      if (r.error || !r.data) { setError(r.error ?? 'Tournament not found.'); setId(null); return; }
      setId(r.data);
    });
    return () => { cancelled = true; };
  }, [code]);

  const { tournament } = useTournament(id ?? undefined);

  if (error) return { tournament: null, loading: false, error };
  if (id === undefined) return { tournament: undefined, loading: true, error: null };
  if (id === null) return { tournament: null, loading: false, error: 'Tournament not found.' };
  return { tournament, loading: tournament === undefined, error: null };
}
