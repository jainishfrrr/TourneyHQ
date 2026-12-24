/**
 * Owner correction reason: the optional reason typed in the "Correct finalized
 * result" dialog travels with the save (onChange(event, { reason })) on its way
 * to save_event(p_reason) and the audit log. Empty → no reason. The database
 * re-validates everything (supabase/tests/run.mjs).
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SportEvent } from '@/types/event';
import { ToastProvider } from '@/hooks/useToast';

vi.mock('@/services/supabaseClient', () => ({ supabaseEnabled: true, supabase: null }));
const { MatchModal } = await import('@/components/match/MatchModal');

const event = (): SportEvent => ({
  id: 'ev1', tournamentId: 't1', sportId: 'badminton', eventTypeKey: 'mens_singles', name: "Men's Singles",
  participantType: 'player', format: 'single-elimination',
  scoring: { type: 'freeform', bestOf: 1, pointsToWin: 21, winBy: 2, unitLabel: 'Game' },
  players: [{ id: 'p1', name: 'Alice' }, { id: 'p2', name: 'Bob' }] as any,
  pairs: [], teams: [], seeds: {}, draw: null, ties: {}, status: 'active', createdAt: 'now',
  matches: [{
    id: 'm1', eventId: 'ev1', round: 1, roundName: 'Final', matchNumber: 1, slotInRound: 0,
    entry1Id: 'p1', entry2Id: 'p2', status: 'completed', resultType: 'normal',
    score: { games: [], winner: 'a' }, winnerId: 'p1', advancerId: 'p1', nextMatchId: null, nextSlot: null,
  }],
});

function open(onChange: (...a: any[]) => void, isOwner = true) {
  render(
    <ToastProvider>
      <MatchModal open onClose={() => {}} event={event()} matchId="m1" tournamentName="Cup" onChange={onChange} isOwner={isOwner} />
    </ToastProvider>
  );
}
afterEach(() => cleanup());

describe('MatchModal: correction reason', () => {
  it('passes the typed reason to onChange together with the cleared event', () => {
    const onChange = vi.fn();
    open(onChange);
    fireEvent.click(screen.getByText('Clear result & re-enter'));
    fireEvent.change(screen.getByPlaceholderText(/wrong score entered/i), { target: { value: '  Wrong score entered by scorer.  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Clear result' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const [ev, opts] = onChange.mock.calls[0];
    expect(ev.matches[0].status).toBe('upcoming');
    expect(opts).toEqual({ reason: 'Wrong score entered by scorer.' });
  });

  it('sends no reason when the field is left empty or whitespace', () => {
    const onChange = vi.fn();
    open(onChange);
    fireEvent.click(screen.getByText('Clear result & re-enter'));
    fireEvent.change(screen.getByPlaceholderText(/wrong score entered/i), { target: { value: '    ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Clear result' }));
    expect(onChange.mock.calls[0][1]).toEqual({ reason: undefined });
  });

  it('caps the textarea at 500 characters', () => {
    open(vi.fn());
    fireEvent.click(screen.getByText('Clear result & re-enter'));
    expect((screen.getByPlaceholderText(/wrong score entered/i) as HTMLTextAreaElement).maxLength).toBe(500);
  });

  it('an operator never gets the control, so no reason/correction path exists in their UI', () => {
    open(vi.fn(), false);
    expect(screen.queryByText('Clear result & re-enter')).toBeNull();
  });
});
