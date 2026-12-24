/** Public discovery UI: a failed search shows the real reason + "Try again" (never "No tournaments found"), and retry recovers. */
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/services/errors';

const svc = vi.hoisted(() => ({ getPublic: vi.fn(), search: vi.fn() }));
vi.mock('@/services/supabaseClient', () => ({ supabaseEnabled: true, supabase: {} }));
vi.mock('@/services/tournamentService', () => ({ tournamentService: { getPublicTournaments: svc.getPublic, searchPublicTournaments: svc.search } }));

import { usePublicDiscovery } from '@/hooks/usePublicDiscovery';

const t = (name: string) => ({ id: name, name }) as never;
beforeEach(() => { svc.getPublic.mockReset(); svc.search.mockReset(); });
afterEach(cleanup);

describe('usePublicDiscovery', () => {
  it('network failure → error with the network message and an EMPTY list; retry() then loads the tournaments', async () => {
    svc.getPublic.mockRejectedValueOnce(new AppError('network', 'x')).mockResolvedValueOnce([t('Rajkot Open')]);
    const { result } = renderHook(() => usePublicDiscovery(''));
    await waitFor(() => expect(result.current.error).toMatch(/^Network error/));
    expect(result.current.tournaments).toEqual([]);
    expect(result.current.loading).toBe(false);
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.tournaments).toHaveLength(1));
    expect(result.current.error).toBeNull();
  });

  it('a permission/database failure is described as such, not as a network problem', async () => {
    svc.getPublic.mockRejectedValueOnce(new AppError('database', 'boom', { message: 'relation "x" does not exist', code: '42P01' }));
    const { result } = renderHook(() => usePublicDiscovery(''));
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.error).not.toMatch(/Network error/);
  });

  it('ignores a slow response for an OLD query (typing "raj" then "rajkot")', async () => {
    let slow!: (v: unknown) => void;
    svc.search.mockImplementation((q: string) => (q === 'raj' ? new Promise((r) => { slow = r; }) : Promise.resolve([t('Rajkot Open')])));
    const { result, rerender } = renderHook(({ q }) => usePublicDiscovery(q), { initialProps: { q: 'raj' } });
    await waitFor(() => expect(svc.search).toHaveBeenCalledWith('raj'));
    rerender({ q: 'rajkot' });
    await waitFor(() => expect(result.current.tournaments.map((x) => x.name)).toEqual(['Rajkot Open']));
    await act(async () => { slow([t('STALE raj result')]); });
    expect(result.current.tournaments.map((x) => x.name)).toEqual(['Rajkot Open']);
  });
});
