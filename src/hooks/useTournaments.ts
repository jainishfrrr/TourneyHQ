import { useCallback, useEffect, useState } from 'react';
import type { Tournament } from '@/types/tournament';
import type { SportEvent } from '@/types/event';
import { tournamentService } from '@/services/tournamentService';
import { storageService } from '@/services/storageService';
import type { PersistOptions } from '@/services/cloudStore';
import { supabaseEnabled } from '@/services/supabaseClient';
import { useToast } from './useToast';

export function useTournamentList() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(() => {
    storageService.hydrateList().then(() => {
      setTournaments(tournamentService.list());
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    const unsub = storageService.subscribe(() => setTournaments(tournamentService.list()));
    if (supabaseEnabled) refresh();
    else { const t = setTimeout(refresh, 200); return () => { clearTimeout(t); unsub(); }; } // brief delay so skeletons show
    return unsub;
  }, [refresh]);

  return { tournaments, loading, refresh };
}

export function useTournament(id: string | undefined) {
  const { show } = useToast();
  const [tournament, setTournament] = useState<Tournament | null | undefined>(undefined);

  const refresh = useCallback(() => {
    if (!id) { setTournament(null); return; }   // nothing to load yet (e.g. public code still resolving)
    storageService.hydrateTournament(id).then(() => setTournament(id ? tournamentService.get(id) : null));
  }, [id]);

  useEffect(() => {
    const unsub = storageService.subscribe(() => { if (id) setTournament(tournamentService.get(id)); });
    refresh();
    return unsub;
  }, [refresh, id]);

  useEffect(() => storageService.onSyncError((msg) => show(msg, 'error')), [show]);

  const persist = useCallback((next: Tournament, opts?: PersistOptions) => {
    const { tournament: saved, ok } = tournamentService.save(next, opts);
    if (!ok) show('Could not save changes — browser storage is unavailable or full.', 'error');
    setTournament(saved);
    return saved;
  }, [show]);

  const update = useCallback((t: Tournament) => persist(t), [persist]);

  /** Replaces one event inside the latest known tournament state (avoids stale-state overwrites). */
  const updateEvent = useCallback((event: SportEvent, opts?: PersistOptions) => {
    if (!id) return;
    const latest = tournamentService.get(id);
    if (latest) persist(tournamentService.withEvent(latest, event), opts);
  }, [id, persist]);

  return { tournament, loading: tournament === undefined, refresh, update, updateEvent };
}
