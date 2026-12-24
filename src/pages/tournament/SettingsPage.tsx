import { useRef, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import type { TournamentContext } from './TournamentLayout';
import { resetEvent } from '@/services/drawService';
import { tournamentService } from '@/services/tournamentService';
import { cloudStore } from '@/services/cloudStore';
import { supabaseEnabled } from '@/services/supabaseClient';
import { MAX_REASON_LENGTH, normalizeReason, validateTournamentDetails } from '@/utils/validators';
import { useRole } from '@/hooks/useRole';
import { AccessPanel } from '@/components/tournament/AccessPanel';
import { SharingPanel } from '@/components/tournament/SharingPanel';
import { Card, Field, Input, Textarea } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { useToast } from '@/hooks/useToast';

export function SettingsPage() {
  const { tournament, update } = useOutletContext<TournamentContext>();
  const { show } = useToast();
  const navigate = useNavigate();
  const role = useRole(tournament.id);
  const [f, setF] = useState({ name: tournament.name, description: tournament.description, location: tournament.location, startDate: tournament.startDate, endDate: tournament.endDate });
  const [confirm, setConfirm] = useState<null | 'reset' | 'delete'>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deletingRef = useRef(false); // synchronous guard: a double-click can't start two deletions before state updates
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  if (supabaseEnabled && !role.loading && !role.isOwner) {
    return <Card className="p-6 text-sm text-muted">Only the tournament owner can change settings. {role.role === 'operator' ? 'You have operator access to matches and scores.' : 'You have read-only access.'}</Card>;
  }

  const closeDelete = () => { if (deletingRef.current) return; setConfirm(null); setDeleteError(null); };

  /** Waits for the server to confirm the deletion before showing success or navigating away;
   *  on failure the tournament stays put and the dialog stays open with the error. */
  const confirmDelete = async () => {
    if (deletingRef.current) return;
    const check = normalizeReason(deleteReason);
    if (check.error) { setDeleteError(check.error); return; }
    deletingRef.current = true;
    setDeleting(true);
    setDeleteError(null);
    const result = await tournamentService.remove(tournament.id, deleteReason);
    deletingRef.current = false;
    if (!result.ok) {
      setDeleting(false);
      setDeleteError(result.error ?? 'Could not delete the tournament. Please try again.');
      return;
    }
    show('Tournament deleted', 'success');
    navigate('/tournaments');
  };

  const save = () => {
    const errs = validateTournamentDetails(f.name, f.startDate, f.endDate);
    if (errs.length) return show(errs[0], 'error');
    update({ ...tournament, ...f, name: f.name.trim() });
    show('Settings saved', 'success');
  };

  return (
    <div className="max-w-2xl flex flex-col gap-5">
      <Card className="p-6 flex flex-col gap-4">
        <div><h2 className="font-display font-semibold text-ink">General</h2><p className="text-xs text-muted mt-0.5">Name, place and dates shown on the dashboard and public page.</p></div>
        <Field label="Tournament name"><Input value={f.name} onChange={set('name')} /></Field>
        <Field label="Location"><Input value={f.location} onChange={set('location')} /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Start date"><Input type="date" value={f.startDate} onChange={set('startDate')} /></Field>
          <Field label="End date"><Input type="date" value={f.endDate} onChange={set('endDate')} /></Field>
        </div>
        <Field label="Description"><Textarea rows={3} value={f.description} onChange={set('description')} /></Field>
        <Button className="self-start" onClick={save}>Save changes</Button>
      </Card>
      {supabaseEnabled && (
        <>
          <SharingPanel tournament={tournament} onChange={update} />
          <AccessPanel tournamentId={tournament.id} members={role.members} locked={cloudStore.isLocked(tournament.id)} onChanged={role.refresh} />
        </>
      )}
      <Card className="p-6 border-danger/30 bg-gradient-to-b from-danger-dim/40 to-surface">
        <h2 className="font-display font-semibold text-danger flex items-center gap-2 mb-1"><AlertTriangle size={17} /> Danger zone</h2>
        <p className="text-sm text-muted mb-4">These actions can't be undone.</p>
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4"><div><p className="text-sm font-medium text-ink">Reset all events</p><p className="text-xs text-muted">Clears every result and unlocks every draw.</p></div><Button variant="secondary" onClick={() => setConfirm('reset')}>Reset</Button></div>
          <div className="flex items-center justify-between gap-4 pt-3 border-t border-border"><div><p className="text-sm font-medium text-ink">Delete tournament</p><p className="text-xs text-muted">Removes all sports, events, draws and results.</p></div><Button variant="danger" onClick={() => setConfirm('delete')}>Delete</Button></div>
        </div>
      </Card>
      <ConfirmDialog open={confirm === 'reset'} onClose={() => setConfirm(null)} danger confirmLabel="Reset all" title="Reset every event?" description="All scores, walkovers and team ties are cleared and all draws are unlocked."
        onConfirm={() => { update({ ...tournament, events: tournament.events.map(resetEvent) }); show('All events reset', 'success'); }} />
      <Modal open={confirm === 'delete'} onClose={closeDelete} title="Delete Tournament?" width="max-w-sm">
        <p className="text-sm text-muted">This permanently removes the tournament and its data. This action cannot be undone.</p>
        {supabaseEnabled && (
          <div className="mt-4">
            <Field label={`Reason (optional, max ${MAX_REASON_LENGTH} characters)`}>
              <Textarea rows={2} value={deleteReason} disabled={deleting} maxLength={MAX_REASON_LENGTH + 50}
                onChange={(e) => { setDeleteReason(e.target.value); setDeleteError(null); }} placeholder="e.g. Duplicate entry, event cancelled…" />
            </Field>
          </div>
        )}
        {deleteError && <p role="alert" className="mt-3 text-sm text-danger bg-danger-dim rounded-lg px-3 py-2">{deleteError}</p>}
        <div className="flex justify-end gap-2 mt-6">
          <Button variant="secondary" onClick={closeDelete} disabled={deleting}>Cancel</Button>
          <Button variant="danger" onClick={confirmDelete} disabled={deleting}>{deleting ? 'Deleting…' : 'Delete Tournament'}</Button>
        </div>
      </Modal>
    </div>
  );
}
