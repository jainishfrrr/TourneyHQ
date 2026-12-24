import { useEffect, useState } from 'react';
import { getMembership } from '@/services/authService';
import { supabaseEnabled } from '@/services/supabaseClient';
import type { TournamentRole, MemberInfo } from '@/services/authService';

export interface RoleInfo {
  role: TournamentRole;
  members: MemberInfo[];
  isOwner: boolean;
  canOperate: boolean; // owner or operator — allowed to open matches, score, walkover, schedule
  loading: boolean;
  /** Set when the role could not be verified (network/session problem). The role then safely falls back to read-only. */
  error: string | null;
  refresh: () => void;
}

/** This session's role for one tournament. Always 'owner' offline (single local user, unchanged behavior). */
export function useRole(tournamentId: string | undefined): RoleInfo {
  const [role, setRole] = useState<TournamentRole>(supabaseEnabled ? 'viewer' : 'owner');
  const [members, setMembers] = useState<MemberInfo[]>([]);
  const [loading, setLoading] = useState(supabaseEnabled);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!supabaseEnabled || !tournamentId) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    getMembership(tournamentId).then((r) => {
      if (cancelled) return;
      setRole(r.role);
      setMembers(r.members);
      setError(r.error ?? null);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [tournamentId, tick]);

  return { role, members, isOwner: role === 'owner', canOperate: role === 'owner' || role === 'operator', loading, error, refresh: () => setTick((t) => t + 1) };
}
