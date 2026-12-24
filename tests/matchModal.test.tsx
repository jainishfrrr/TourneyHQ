/**
 * MatchModal: only the OWNER should see the "Clear result & re-enter"
 * control on an already-completed match (reopening/correcting/deleting a
 * finalized result is owner-only). This is a UX nicety, not the security
 * boundary — the real boundary is enforced inside save_event() at the
 * database layer (see supabase/tests/run.mjs, "REOPEN / DELETE RESULT /
 * CHANGE WINNER"). This file only checks that an operator genuinely
 * doesn't see a control they'd be rejected for using.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SportEvent } from '@/types/event';
import { MatchModal } from '@/components/match/MatchModal';
import { ToastProvider } from '@/hooks/useToast';

function buildEvent(): SportEvent {
  return {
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
  };
}

function renderModal(isOwner: boolean, onChange = vi.fn()) {
  const event = buildEvent();
  return render(
    <ToastProvider>
      <MatchModal open onClose={() => {}} event={event} matchId="m1" tournamentName="Test Cup" onChange={onChange} readOnly={false} isOwner={isOwner} />
    </ToastProvider>
  );
}

afterEach(() => { cleanup(); });

describe('MatchModal: owner-only correction of a finalized match', () => {
  it('OWNER sees "Clear result & re-enter" on a completed match', () => {
    renderModal(true);
    expect(screen.getByText('Clear result & re-enter')).toBeTruthy();
  });

  it('OPERATOR (isOwner=false) does not see the clear/reopen control at all', () => {
    renderModal(false);
    expect(screen.queryByText('Clear result & re-enter')).toBeNull();
    expect(screen.getByText(/only the tournament owner can correct a finalized result/i)).toBeTruthy();
  });

  it('clicking clear opens an owner-facing confirmation naming the finalized-result risk', () => {
    renderModal(true);
    fireEvent.click(screen.getByText('Clear result & re-enter'));
    expect(screen.getByText('Correct finalized result')).toBeTruthy();
    expect(screen.getByText(/already been finalized/i)).toBeTruthy();
  });

  it('a readOnly viewer sees neither the control nor the owner-only note', () => {
    const event = buildEvent();
    render(
      <ToastProvider>
        <MatchModal open onClose={() => {}} event={event} matchId="m1" tournamentName="Test Cup" onChange={vi.fn()} readOnly isOwner={false} />
      </ToastProvider>
    );
    expect(screen.queryByText('Clear result & re-enter')).toBeNull();
    expect(screen.queryByText(/only the tournament owner can correct/i)).toBeNull();
  });
});
