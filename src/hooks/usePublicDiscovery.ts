import { useCallback, useEffect, useRef, useState } from 'react';
import type { Tournament } from '@/types/tournament';
import { tournamentService } from '@/services/tournamentService';
import { supabaseEnabled } from '@/services/supabaseClient';
import { describeError } from '@/services/errors';

const DEBOUNCE_MS = 300;

/**
 * Public tournament discovery + search, debounced. The actual filtering
 * (is_public = true, name/location match) happens in Postgres via
 * tournamentService.searchPublicTournaments — this hook only manages the
 * debounce timer and loading/error state around that one call.
 *
 * - A failed search is an ERROR (with the real kind: network / auth / permission / database),
 *   never an empty result list.
 * - Out-of-order responses are ignored (typing "raj" then "rajkot" can't show the "raj" results).
 * - `retry()` re-runs the current query immediately.
 */
export function usePublicDiscovery(query: string) {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(supabaseEnabled);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const latest = useRef(0);

  useEffect(() => {
    if (!supabaseEnabled) { setLoading(false); return; }
    setLoading(true);
    clearTimeout(timer.current);
    const run = ++latest.current;
    timer.current = setTimeout(() => {
      setError(null);
      const q = query.trim();
      (q ? tournamentService.searchPublicTournaments(q) : tournamentService.getPublicTournaments())
        .then((list) => { if (run !== latest.current) return; setTournaments(list); setLoading(false); })
        .catch((err) => {
          if (run !== latest.current) return;
          setTournaments([]);
          setError(describeError(err));
          setLoading(false);
        });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer.current);
  }, [query, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { tournaments, loading, error, retry };
}
