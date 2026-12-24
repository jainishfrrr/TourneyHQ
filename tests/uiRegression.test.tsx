/**
 * UI regression tests — real user interactions through the actual <App/> router
 * (offline/local mode, hermetic: see vitest.config.ts). Complements ui.test.tsx
 * (route smoke, acceptance flow) and public.test.tsx / dashboard.test.tsx (cloud mocks).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../src/App';
import { buildDemoTournament } from '../src/data/demoData';
import { storageService } from '../src/services/storageService';

const errors: string[] = [];
beforeEach(() => {
  localStorage.clear();
  errors.length = 0;
  vi.spyOn(console, 'error').mockImplementation((...a) => { errors.push(a.map(String).join(' ')); });
  Element.prototype.scrollTo = () => {};
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const at = (path: string) => { window.history.pushState({}, '', path); return render(<App />); };
const fatal = () => errors.filter((e) => !/act\(|not wrapped in act|Not implemented/.test(e));
const seed = () => { const demo = buildDemoTournament(); storageService.seedDemoData(demo); return demo; };
const ev = (demo: ReturnType<typeof seed>, sport: string, key?: string) =>
  demo.events.find((e) => e.sportId === sport && (!key || e.eventTypeKey === key))!;

describe('Dashboard & discovery (offline)', () => {
  it('shows the tournament card, opens it, and Ctrl+K focuses search', async () => {
    const user = userEvent.setup();
    const demo = seed();
    at('/');
    const card = await screen.findByText('Ahmedabad Sports Championship 2026');
    const search = screen.getByPlaceholderText(/Search tournaments/i) as HTMLInputElement;
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await waitFor(() => expect(document.activeElement).toBe(search));
    await user.type(search, 'ahm');
    expect(search.value).toBe('ahm');
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(search.value).toBe('');
    const again = await screen.findByText('Ahmedabad Sports Championship 2026');
    await user.click(again.closest('a') ?? again);
    await waitFor(() => expect(window.location.pathname).toBe(`/tournaments/${demo.id}`));
    expect(card).toBeTruthy();
    expect(fatal(), fatal().join('\n')).toEqual([]);
  });
});

describe('Create tournament workflow', () => {
  it('blocks Next on an empty name and on an end date before the start date', async () => {
    const user = userEvent.setup();
    at('/tournaments/new');
    await user.click(await screen.findByRole('button', { name: /Next/ }));
    expect(storageService.getAllTournaments()).toHaveLength(0);
    expect(screen.getByRole('heading', { name: 'Tournament details' })).toBeTruthy();
    await user.type(screen.getByPlaceholderText(/Ahmedabad Sports Championship/), 'Date Test');
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-12-10' } });
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-12-01' } });
    await user.click(screen.getByRole('button', { name: /Next/ }));
    expect(screen.getByRole('heading', { name: 'Tournament details' })).toBeTruthy();
  });

  it('requires a sport and an event, Back keeps entered data, and "Create as draft" stores an unstarted event', async () => {
    const user = userEvent.setup();
    at('/tournaments/new');
    await user.type(await screen.findByPlaceholderText(/Ahmedabad Sports Championship/), 'Draft Cup');
    await user.type(screen.getByPlaceholderText('City, venue'), 'Vadodara');
    await user.click(screen.getByRole('button', { name: /Next/ }));
    await user.click(screen.getByRole('button', { name: /Next/ }));               // no sport → stays
    expect(screen.getByRole('heading', { name: /Select sports/ })).toBeTruthy();
    await user.click(screen.getByRole('checkbox', { name: /Badminton/ }));
    await user.click(screen.getByRole('button', { name: /Next/ }));
    await user.click(screen.getByRole('button', { name: /Next/ }));               // no event → stays
    await screen.findByText(/Each event gets its own participants/);
    await user.click(screen.getByRole('checkbox', { name: /Men's Singles/ }));
    await user.click(screen.getByRole('button', { name: /Next/ }));
    await user.click(screen.getByRole('button', { name: 'Bulk add' }));
    fireEvent.change(screen.getByLabelText('Bulk add'), { target: { value: 'A\nB\nC\nD' } });
    await user.click(screen.getByRole('button', { name: 'Add all' }));
    await screen.findByText('4 players');
    await user.click(screen.getByRole('button', { name: /Back/ }));               // events
    await user.click(screen.getByRole('button', { name: /Back/ }));               // sports
    await user.click(screen.getByRole('button', { name: /Back/ }));               // details
    expect((screen.getByPlaceholderText('City, venue') as HTMLInputElement).value).toBe('Vadodara');
    for (let i = 0; i < 6; i++) await user.click(screen.getByRole('button', { name: /Next/ }));
    await screen.findByText('Ready');
    await user.click(screen.getByRole('button', { name: /Create as draft/ }));
    await waitFor(() => expect(storageService.getAllTournaments()).toHaveLength(1));
    const t = storageService.getAllTournaments()[0];
    expect(t.name).toBe('Draft Cup');
    expect(t.location).toBe('Vadodara');
    expect(t.events[0].status).not.toBe('active');
    expect(fatal(), fatal().join('\n')).toEqual([]);
  });

  it('review step: removing an event disables creation', async () => {
    const user = userEvent.setup();
    at('/tournaments/new');
    await user.type(await screen.findByPlaceholderText(/Ahmedabad Sports Championship/), 'Remove Test');
    await user.click(screen.getByRole('button', { name: /Next/ }));
    await user.click(screen.getByRole('checkbox', { name: /Badminton/ }));
    await user.click(screen.getByRole('button', { name: /Next/ }));
    await user.click(screen.getByRole('checkbox', { name: /Men's Singles/ }));
    await user.click(screen.getByRole('button', { name: /Next/ }));            // participants
    await user.click(screen.getByRole('button', { name: 'Bulk add' }));
    fireEvent.change(screen.getByLabelText('Bulk add'), { target: { value: 'A\nB\nC\nD' } });
    await user.click(screen.getByRole('button', { name: 'Add all' }));
    for (let i = 0; i < 3; i++) await user.click(screen.getByRole('button', { name: /Next/ })); // format, draw, review
    await user.click(await screen.findByRole('button', { name: /Remove .*Men's Singles/ }));
    await screen.findByText(/All events were removed/);
    expect((screen.getByRole('button', { name: /Create & start all/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Global settings', () => {
  it('adds a demo tournament, exports JSON, and only deletes after confirming', async () => {
    const user = userEvent.setup();
    const create = vi.fn(() => 'blob:x'); const revoke = vi.fn();
    (URL as any).createObjectURL = create; (URL as any).revokeObjectURL = revoke;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    at('/settings');
    await user.click(await screen.findByRole('button', { name: /Add demo tournament/ }));
    expect(storageService.getAllTournaments()).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /Export JSON/ }));
    expect(create).toHaveBeenCalledTimes(1);
    const blob = (create.mock.calls[0] as unknown as [Blob])[0];
    expect(blob.size).toBeGreaterThan(100);
    await user.click(screen.getByRole('button', { name: 'Delete all data' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(storageService.getAllTournaments()).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Delete all data' }));
    await user.click(await screen.findByRole('button', { name: 'Delete everything' }));
    await waitFor(() => expect(storageService.getAllTournaments()).toHaveLength(0));
  });
});

describe('Join tournament (offline)', () => {
  it('explains that cloud access is not set up instead of showing a dead form', async () => {
    at('/join');
    await screen.findByText("Cloud access isn't set up");
    expect(screen.queryByLabelText(/Tournament code/)).toBeNull();
  });
});

describe('Event participants', () => {
  it('shows per-participant progress and adds a player to a draft event', async () => {
    const user = userEvent.setup();
    const demo = seed();
    const done = ev(demo, 'tableTennis');
    at(`/tournaments/${demo.id}/events/${done.id}/participants`);
    await screen.findByText('Progress');
    expect(screen.getAllByText('Champion').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Eliminated').length).toBeGreaterThan(0);
    cleanup();
    const draft = ev(demo, 'tennis');
    at(`/tournaments/${demo.id}/events/${draft.id}/participants`);
    await user.click(await screen.findByRole('button', { name: 'Bulk add' }));
    fireEvent.change(screen.getByLabelText('Bulk add'), { target: { value: 'Newcomer One\nNewcomer Two' } });
    await user.click(screen.getByRole('button', { name: 'Add all' }));
    await screen.findByText('8 players');
    expect(storageService.getAllTournaments()[0].events.find((e) => e.id === draft.id)!.players).toHaveLength(8);
  });
});

describe('Event matches', () => {
  it('filters by status and round, and opens a match for scoring', async () => {
    const user = userEvent.setup();
    const demo = seed();
    const e = ev(demo, 'badminton', 'mens_singles');
    at(`/tournaments/${demo.id}/events/${e.id}/matches`);
    await screen.findByRole('heading', { name: /^Matches/ });
    const all = screen.getAllByText(/^#\d/).length;
    await user.selectOptions(screen.getByLabelText('Filter by status'), 'completed');
    const completed = screen.getAllByText('completed').length;
    expect(completed).toBe(e.matches.filter((m) => m.status === 'completed').length);
    expect(screen.getAllByText(/^#\d/).length).toBeLessThan(all);
    await user.selectOptions(screen.getByLabelText('Filter by status'), 'all');
    await user.selectOptions(screen.getByLabelText('Filter by round'), 'Semi Final');
    expect(screen.getAllByText(/^#\d/).length).toBe(2);
    await user.selectOptions(screen.getByLabelText('Filter by round'), 'all');
    await user.click(screen.getAllByRole('button', { name: /Aarav Shah/ })[0]);
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('shows an empty state when no draw exists', async () => {
    const demo = seed();
    const e = ev(demo, 'badminton', 'mens_doubles');
    const t = storageService.getAllTournaments()[0];
    storageService.updateTournament({ ...t, events: t.events.map((x) => (x.id === e.id ? { ...x, matches: [], draw: null, status: 'draft' } : x)) } as any);
    at(`/tournaments/${demo.id}/events/${e.id}/matches`);
    await screen.findByText('No matches yet');
  });
});

describe('Event results', () => {
  it('shows standings with champion and a result row per completed match', async () => {
    const demo = seed();
    const tt = ev(demo, 'tableTennis');
    at(`/tournaments/${demo.id}/events/${tt.id}/results`);
    await screen.findByText('Final standings');
    expect(screen.getAllByText('Champion').length).toBeGreaterThan(0);
    expect(screen.getByText('Runner-up')).toBeTruthy();
    const rows = within(screen.getByRole('table')).getAllByRole('row').length - 1;
    expect(rows).toBe(tt.matches.filter((m) => m.status === 'completed').length);
  });

  it('an event with no results says so', async () => {
    const demo = seed();
    const t = ev(demo, 'tennis');
    at(`/tournaments/${demo.id}/events/${t.id}/results`);
    await screen.findByText('No results yet');
  });
});

describe('Bracket rendering & interaction', () => {
  it('renders every round, zoom controls work, round jump and match click open the right things', async () => {
    const user = userEvent.setup();
    const demo = seed();
    const e = ev(demo, 'badminton', 'mens_singles');
    at(`/tournaments/${demo.id}/events/${e.id}/draw`);
    const nav = await screen.findByRole('navigation', { name: 'Jump to round' });
    expect(within(nav).getAllByRole('button').length).toBe(3);                    // QF / SF / Final
    const pct = () => screen.getByLabelText('Bracket (scrollable)').parentElement!.querySelector('[aria-live="polite"]')!.textContent;
    expect(pct()).toBe('100%');
    await user.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(pct()).toBe('85%');
    await user.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(pct()).toBe('100%');
    await user.click(within(nav).getByRole('button', { name: /Semi/ }));          // must not throw
    const card = screen.getAllByRole('button', { name: /^Open match #1:/ })[0];
    await user.click(card);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(fatal(), fatal().join('\n')).toEqual([]);
  });
});

describe('Live scoring', () => {
  it('+ / − buttons drive the scoreboard; Save stays disabled until a valid winner and then persists + advances', async () => {
    const user = userEvent.setup();
    const demo = seed();
    const e = ev(demo, 'badminton', 'mens_singles');
    at(`/tournaments/${demo.id}/events/${e.id}/matches`);
    await user.click((await screen.findAllByRole('button', { name: /Vivaan Patel|Aditya Mehta/ })).find((b) => /upcoming/.test(b.textContent ?? '')) ?? (await screen.findAllByRole('button', { name: /Vivaan Patel/ }))[0]);
    const dlg = await screen.findByRole('dialog');
    const save = within(dlg).getByRole('button', { name: 'Save result' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    const addA = () => within(dlg).getAllByRole('button', { name: /Add one point, game 1, first side/ })[0];
    for (let i = 0; i < 3; i++) await user.click(addA());
    expect((within(dlg).getAllByLabelText(/Game 1/)[0] as HTMLInputElement).value).toBe('3');
    await user.click(within(dlg).getAllByRole('button', { name: /Remove one point, game 1, first side/ })[0]);
    expect((within(dlg).getAllByLabelText(/Game 1/)[0] as HTMLInputElement).value).toBe('2');
    expect(save.disabled).toBe(true);                                             // 2–0 is not a finished game
    const [a1, b1] = within(dlg).getAllByLabelText(/Game 1/) as HTMLInputElement[];
    fireEvent.change(a1, { target: { value: '21' } }); fireEvent.change(b1, { target: { value: '10' } });
    await user.click(within(dlg).getByRole('button', { name: /Add game/ }));
    const [a2, b2] = within(dlg).getAllByLabelText(/Game 2/) as HTMLInputElement[];
    fireEvent.change(a2, { target: { value: '21' } }); fireEvent.change(b2, { target: { value: '19' } });
    await within(dlg).findByText(/Winner:/);
    expect(save.disabled).toBe(false);
    await user.click(save);
    await waitFor(() => {
      const after = storageService.getAllTournaments()[0].events.find((x) => x.id === e.id)!;
      expect(after.matches.filter((m) => m.status === 'completed').length).toBe(e.matches.filter((m) => m.status === 'completed').length + 1);
    });
    expect(fatal(), fatal().join('\n')).toEqual([]);
  });

  it('rejects an impossible score (22–5 in a first-to-21 game is fine, 25–5 is not)', async () => {
    const user = userEvent.setup();
    const demo = seed();
    const e = ev(demo, 'badminton', 'mens_singles');
    at(`/tournaments/${demo.id}/events/${e.id}/matches`);
    const btn = (await screen.findAllByRole('button', { name: /Vivaan Patel|Aditya Mehta/ })).find((b) => /upcoming/.test(b.textContent ?? ''))!;
    await user.click(btn);
    const dlg = await screen.findByRole('dialog');
    const [a, b] = within(dlg).getAllByLabelText(/Game 1/) as HTMLInputElement[];
    fireEvent.change(a, { target: { value: '25' } }); fireEvent.change(b, { target: { value: '5' } });
    expect((within(dlg).getByRole('button', { name: 'Save result' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
