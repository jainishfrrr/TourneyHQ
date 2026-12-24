/**
 * Dashboard: "My tournaments" vs "Discover tournaments" + search UX.
 * Mocks supabase-js at the network boundary (see tests/discovery.test.ts
 * and tests/cloudStore.test.ts for the same pattern) and renders the
 * actual Dashboard component.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/hooks/useToast';

interface Row {
  id: string; code: string; name: string; description: string; location: string;
  start_date: string | null; end_date: string | null; status: string; is_public: boolean;
  created_at: string; updated_at: string;
}

const state = {
  tournaments: new Map<string, Row>(),
  events: new Map<string, any>(),
  members: new Map<string, any[]>(),
  uid: 'viewer-1',
};

function row(id: string, overrides: Partial<Row>): Row {
  return {
    id, code: `${id.toUpperCase()}-2026-0001`, name: '', description: '', location: '',
    start_date: null, end_date: null, status: 'active', is_public: false,
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function reset() {
  state.tournaments.clear();
  state.events.clear();
  state.members.clear();

  state.tournaments.set('mine1', row('mine1', { name: 'My Club Championship', location: 'Surat', is_public: false }));
  state.members.set('mine1', [{ user_id: state.uid, role: 'owner', label: 'Me' }]);
  state.events.set('ev-mine1', { id: 'ev-mine1', tournament_id: 'mine1', sport_id: 'badminton', event_type_key: 'mens_singles', name: "Men's Singles", status: 'active', version: 1, data: { players: [], teams: [], matches: [] } });

  state.tournaments.set('pub1', row('pub1', { name: 'Ahmedabad Sports Championship', location: 'Ahmedabad', is_public: true }));
  state.tournaments.set('pub2', row('pub2', { name: 'Rajkot Badminton Open', location: 'Rajkot', is_public: true }));
}

function searchRows(query: string | null): Row[] {
  const q = (query ?? '').trim().toLowerCase();
  return [...state.tournaments.values()]
    .filter((t) => t.is_public === true)
    .filter((t) => !q || t.name.toLowerCase().includes(q) || t.location.toLowerCase().includes(q));
}

vi.mock('@/services/supabaseClient', () => ({
  supabaseEnabled: true,
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: state.uid } } } }),
      getUser: async () => ({ data: { user: { id: state.uid } } }),
      signInAnonymously: async () => ({ data: {}, error: null }),
    },
    from(table: string) {
      const builder: any = {
        _filters: [] as [string, string][],
        select() { return builder; },
        eq(col: string, val: string) { builder._filters.push([col, val]); return builder; },
        in(col: string, vals: string[]) { builder._filters.push([col, vals.join(',')]); return builder; },
        maybeSingle: async () => ({ data: null, error: null }),
        then(resolve: (v: any) => void) {
          if (table === 'events') {
            const rows = [...state.events.values()].filter((e) =>
              builder._filters.every(([c, v]: [string, string]) => (c === 'tournament_id' ? v.split(',').includes(e.tournament_id) : String((e as any)[c]) === v))
            );
            resolve({ data: rows, error: null });
          } else if (table === 'tournaments') {
            const ids = builder._filters.find(([c]: [string, string]) => c === 'id')?.[1]?.split(',');
            const rows = [...state.tournaments.values()].filter((t) => !ids || ids.includes(t.id));
            resolve({ data: rows, error: null });
          } else if (table === 'tournament_members') {
            const uid = builder._filters.find(([c]: [string, string]) => c === 'user_id')?.[1];
            const rows = [...state.members.entries()].flatMap(([tid, ms]) => ms.filter((m) => m.user_id === uid).map((m) => ({ tournament_id: tid, ...m })));
            resolve({ data: rows, error: null });
          } else resolve({ data: [], error: null });
        },
      };
      return builder;
    },
    rpc(fn: string, args: Record<string, unknown>) {
      if (fn === 'search_public_tournaments') {
        return Promise.resolve({ data: searchRows(args.p_query as string | null), error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
    channel() { return { on() { return this; }, subscribe() { return this; }, unsubscribe() {} }; },
  },
}));

const { Dashboard } = await import('@/pages/Dashboard');

function renderDashboard() {
  return render(
    <ToastProvider>
      <MemoryRouter><Dashboard /></MemoryRouter>
    </ToastProvider>
  );
}

beforeEach(reset);
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Dashboard: My tournaments vs Discover tournaments', () => {
  it('shows My tournaments and Discover tournaments as distinct sections', async () => {
    renderDashboard();
    await waitFor(() => expect(screen.getByText('My Club Championship')).toBeTruthy());
    expect(screen.getByText('My tournaments')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Discover tournaments')).toBeTruthy());
    await waitFor(() => expect(screen.getByText('Ahmedabad Sports Championship')).toBeTruthy());
    expect(screen.getByText('Rajkot Badminton Open')).toBeTruthy();
  });

  it('has a search input with the expected placeholder', async () => {
    renderDashboard();
    expect(screen.getByPlaceholderText('Search tournaments by name or city…')).toBeTruthy();
  });

  it('debounced search narrows Discover results and hides My tournaments while searching', async () => {
    renderDashboard();
    await waitFor(() => expect(screen.getByText('Ahmedabad Sports Championship')).toBeTruthy());

    const input = screen.getByPlaceholderText('Search tournaments by name or city…');
    fireEvent.change(input, { target: { value: 'Rajkot' } });

    await waitFor(() => expect(screen.getByText('Rajkot Badminton Open')).toBeTruthy(), { timeout: 2000 });
    expect(screen.queryByText('Ahmedabad Sports Championship')).toBeNull();
    expect(screen.queryByText('My Club Championship')).toBeNull(); // hidden while a search is active
    expect(screen.getByText('Search results')).toBeTruthy();
  });

  it('shows a clear button once text is entered, and clearing it restores the full list', async () => {
    renderDashboard();
    await waitFor(() => expect(screen.getByText('Ahmedabad Sports Championship')).toBeTruthy());

    const input = screen.getByPlaceholderText('Search tournaments by name or city…');
    expect(screen.queryByLabelText('Clear search')).toBeNull();
    fireEvent.change(input, { target: { value: 'Rajkot' } });
    await waitFor(() => expect(screen.getByLabelText('Clear search')).toBeTruthy());

    fireEvent.click(screen.getByLabelText('Clear search'));
    await waitFor(() => expect(screen.getByText('Ahmedabad Sports Championship')).toBeTruthy());
    expect(screen.getByText('My Club Championship')).toBeTruthy();
  });

  it('shows "No tournaments found" for a search with no matches', async () => {
    renderDashboard();
    const input = screen.getByPlaceholderText('Search tournaments by name or city…');
    fireEvent.change(input, { target: { value: 'Nonexistent City XYZ' } });
    await waitFor(() => expect(screen.getByText('No tournaments found')).toBeTruthy(), { timeout: 2000 });
  });

  it('search is case-insensitive and matches partial text', async () => {
    renderDashboard();
    const input = screen.getByPlaceholderText('Search tournaments by name or city…');
    fireEvent.change(input, { target: { value: 'badminton' } });
    await waitFor(() => expect(screen.getByText('Rajkot Badminton Open')).toBeTruthy(), { timeout: 2000 });
  });

  it('each discovered tournament has a working "View tournament" link to /tournament/:code', async () => {
    renderDashboard();
    await waitFor(() => expect(screen.getByText('Ahmedabad Sports Championship')).toBeTruthy());
    const links = screen.getAllByText('View tournament');
    expect(links.length).toBeGreaterThan(0);
    const href = links[0].closest('a')?.getAttribute('href');
    expect(href).toMatch(/^\/tournament\//);
  });
});
