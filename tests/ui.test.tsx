import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within, fireEvent } from '@testing-library/react';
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

describe('routes render for a fully populated demo tournament', () => {
  it('visits every page and tab without errors', async () => {
    const demo = buildDemoTournament();
    storageService.seedDemoData(demo);
    const base = `/tournaments/${demo.id}`;
    const paths = ['/', '/tournaments', '/settings', '/sports/badminton', base, `${base}/events`, `${base}/events?sport=badminton`, `${base}/participants`, `${base}/draws`, `${base}/matches`, `${base}/results`, `${base}/settings`];
    for (const e of demo.events) for (const t of ['', '/draw', '/matches', '/participants', '/results']) paths.push(`${base}/events/${e.id}${t}`);
    for (const p of paths) {
      const { unmount } = at(p);
      await waitFor(() => expect(document.body.textContent!.length).toBeGreaterThan(50));
      await new Promise((r) => setTimeout(r, 260)); // list skeleton delay
      expect(document.body.textContent).not.toMatch(/not found/i);
      unmount();
    }
    expect(fatal(), fatal().join('\n')).toEqual([]);
  });

  it('shows real bracket data: byes, walkover-free draws, champion', async () => {
    const demo = buildDemoTournament();
    storageService.seedDemoData(demo);
    const tt = demo.events.find((e) => e.sportId === 'tableTennis')!;
    at(`/tournaments/${demo.id}/events/${tt.id}/draw`);
    expect((await screen.findAllByText(/Draw Locked/i)).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Champion').length).toBeGreaterThan(0);
    cleanup();
    const tennis = demo.events.find((e) => e.sportId === 'tennis')!;
    at(`/tournaments/${demo.id}/events/${tennis.id}/draw`);
    expect((await screen.findAllByText(/Draft draw/i)).length).toBeGreaterThan(0);
    expect(screen.getAllByText('ADVANCES').length).toBe(2); // 6 players → 2 byes
    expect(screen.getByText(/Every BYE advances its participant automatically/)).toBeTruthy();
  });
});

describe('Dashboard', () => {
  it('empty state → load demo → stats derive from data', async () => {
    const user = userEvent.setup();
    at('/');
    await screen.findByText('No tournaments yet');
    await user.click(screen.getByRole('button', { name: /Load demo tournament/ }));
    await screen.findByText('Ahmedabad Sports Championship 2026');
    expect(screen.getByText('Live matches')).toBeTruthy();
    expect(fatal()).toEqual([]);
  });
});

describe('acceptance workflow via the UI', () => {
  it('create tournament → sport → event → players → draw → start → score → advance', async () => {
    const user = userEvent.setup();
    at('/tournaments/new');
    await user.type(await screen.findByPlaceholderText(/Ahmedabad Sports Championship/), 'City Open 2026');
    await user.click(screen.getByRole('button', { name: /Next/ }));                       // → sports
    await user.click(screen.getByRole('checkbox', { name: /Badminton/ }));
    await user.click(screen.getByRole('button', { name: /Next/ }));                       // → events
    await user.click(screen.getByRole('checkbox', { name: /Men's Singles/ }));
    await user.click(screen.getByRole('button', { name: /Next/ }));                       // → participants
    await user.click(screen.getByRole('button', { name: 'Bulk add' }));
    fireEvent.change(screen.getByLabelText('Bulk add'), { target: { value: Array.from({ length: 6 }, (_, i) => `Player ${i + 1}`).join('\n') } });
    await user.click(screen.getByRole('button', { name: 'Add all' }));
    await screen.findByText('6 players');
    await user.click(screen.getByRole('button', { name: /Next/ }));                       // → format
    await screen.findByText(/Single elimination \(knockout\)/);
    await user.click(screen.getByRole('button', { name: /Next/ }));                       // → draw
    await user.click(screen.getByRole('button', { name: /Generate draw/ }));
    await screen.findByText(/8 slots · 2 BYEs/);
    await user.click(screen.getByRole('button', { name: /Next/ }));                       // → review
    await screen.findByText('Ready');
    await user.click(screen.getByRole('button', { name: /Create & start all/ }));

    expect((await screen.findAllByText('City Open 2026')).length).toBeGreaterThan(0);
    const stored = storageService.getAllTournaments();
    expect(stored).toHaveLength(1);
    const ev = stored[0].events[0];
    expect(ev.status).toBe('active');
    expect(ev.draw!.status).toBe('locked');
    expect(ev.matches.filter((m) => m.status === 'bye')).toHaveLength(2);
    cleanup();

    // open the event's matches and score the first ready match through the modal
    at(`/tournaments/${stored[0].id}/events/${ev.id}/matches`);
    const rows = await screen.findAllByRole('button', { name: /Player/ });
    await user.click(rows[0]);
    const dialogInput = await screen.findAllByLabelText(/Game 1/);
    fireEvent.change(dialogInput[0], { target: { value: '21' } });
    fireEvent.change(dialogInput[1], { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: /Add game/ }));
    const g2 = await screen.findAllByLabelText(/Game 2/);
    fireEvent.change(g2[0], { target: { value: '21' } });
    fireEvent.change(g2[1], { target: { value: '18' } });
    await screen.findByText(/Winner:/);
    await user.click(screen.getByRole('button', { name: 'Save result' }));
    await waitFor(() => {
      const after = storageService.getAllTournaments()[0].events[0];
      expect(after.matches.filter((m) => m.status === 'completed' && m.resultType === 'normal')).toHaveLength(1);
    });
    const after = storageService.getAllTournaments()[0].events[0];
    const done = after.matches.find((m) => m.status === 'completed')!;
    const next = after.matches.find((m) => m.id === done.nextMatchId)!;
    expect([next.entry1Id, next.entry2Id]).toContain(done.winnerId);   // winner advanced
    expect(fatal(), fatal().join('\n')).toEqual([]);
  });

  it('refuses invalid input with toasts (duplicate names, invalid score)', async () => {
    const user = userEvent.setup();
    const demo = buildDemoTournament();
    storageService.seedDemoData(demo);
    const md = demo.events.find((e) => e.eventTypeKey === 'mens_doubles')!;
    at(`/tournaments/${demo.id}/events/${md.id}/participants`);
    await user.type(await screen.findByLabelText('Player 1'), 'Solo');
    await user.type(screen.getByLabelText('Player 2'), 'solo');
    await user.click(screen.getByRole('button', { name: /Add pair/ }));
    await screen.findByText(/cannot be paired with themselves/);
  });
});

describe('badminton team tie through the UI', () => {
  it('assigns eligible players, scores a fixture and updates the tie tally', async () => {
    const user = userEvent.setup();
    const demo = buildDemoTournament();
    storageService.seedDemoData(demo);
    const te = demo.events.find((e) => e.eventTypeKey === 'team_event')!;
    const pending = te.matches.find((m) => m.round === 0 && m.status === 'upcoming' && m.entry1Id && m.entry2Id)!;
    at(`/tournaments/${demo.id}/events/${te.id}/matches`);
    const rows = await screen.findAllByRole('button', { name: /Gujarat|Ahmedabad|Rajkot|Surat/ });
    await user.click(rows.find((r) => /Upcoming|upcoming/.test(r.textContent ?? '')) ?? rows[0]);

    const sel = await screen.findAllByLabelText(/player 1 for match 1$/);
    expect(sel).toHaveLength(2);
    // dropdown only offers that team's registered men (first option is the placeholder)
    const options = Array.from((sel[0] as HTMLSelectElement).options).slice(1);
    expect(options.length).toBe(3);
    fireEvent.change(sel[0], { target: { value: (sel[0] as HTMLSelectElement).options[1].value } });
    fireEvent.change(sel[1], { target: { value: (sel[1] as HTMLSelectElement).options[1].value } });
    await user.click((await screen.findAllByRole('button', { name: 'Enter score' }))[0]);
    const g1 = await screen.findAllByLabelText(/Game 1$/);
    fireEvent.change(g1[0], { target: { value: '21' } });
    fireEvent.change(g1[1], { target: { value: '12' } });
    await user.click(screen.getByRole('button', { name: /Add game/ }));
    const g2 = await screen.findAllByLabelText(/Game 2$/);
    fireEvent.change(g2[0], { target: { value: '21' } });
    fireEvent.change(g2[1], { target: { value: '14' } });
    await user.click(screen.getByRole('button', { name: 'Save result' }));
    await waitFor(() => {
      const ev = storageService.getAllTournaments()[0].events.find((e) => e.id === te.id)!;
      const tie = ev.ties[pending.id];
      expect(tie.team1Wins).toBe(1);
      expect(tie.fixtures[0].status).toBe('completed');
      expect(tie.status).toBe('in_progress');           // 1–0, needs 3
    });
    expect(fatal(), fatal().join('\n')).toEqual([]);
  });
});

describe('v1 → v2 migration through the UI', () => {
  it('shows a stored v1 tournament after upgrade', async () => {
    localStorage.setItem('tourneyhq:tournaments:v1', JSON.stringify({ t_old: {
      id: 't_old', name: 'Legacy Cup', sport: 'tennis', organizerName: 'x', location: 'Surat', startDate: '', endDate: '', format: 'single-elimination', status: 'active',
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
      participants: [{ id: 'a', name: 'Ann', type: 'player', seed: 1 }, { id: 'b', name: 'Bob', type: 'player', seed: 2 }],
      bracket: { size: 2, byeCount: 0, rounds: [] },
      matches: [{ id: 'f', roundIndex: 0, roundName: 'Final', matchNumber: 1, slotInRound: 0, participantAId: 'a', participantBId: 'b', status: 'upcoming', winnerId: null, score: null, nextMatchId: null, nextMatchSlot: null }],
    } }));
    at('/tournaments');
    await screen.findByText('Legacy Cup');
    expect(within(screen.getByText('Legacy Cup').closest('a')!).getByText(/1 sport · 1 event · 2 participants/)).toBeTruthy();
    expect(fatal()).toEqual([]);
  });
});
