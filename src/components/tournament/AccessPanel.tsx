import { useState } from 'react';
import { Copy, KeyRound, Lock, LockOpen, ShieldCheck, Trash2 } from 'lucide-react';
import { accessService } from '@/services/authService';
import type { MemberInfo } from '@/services/authService';
import { cloudStore } from '@/services/cloudStore';
import { Badge, Card, Field, Input } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Modal';
import { useToast } from '@/hooks/useToast';

/** Owner-only: tournament code, operator password, operator roster, and lock control.
 *  Every action here is re-checked by RLS/RPC server-side regardless of what this UI shows. */
export function AccessPanel({ tournamentId, members, locked, onChanged }: {
  tournamentId: string; members: MemberInfo[]; locked: boolean; onChanged: () => void;
}) {
  const { show } = useToast();
  const [newPassword, setNewPassword] = useState('');
  const [confirmRevoke, setConfirmRevoke] = useState<MemberInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const code = cloudStore.getCode(tournamentId) ?? '—';

  const copy = () => { navigator.clipboard?.writeText(code); show('Code copied', 'success'); };

  const changePassword = async () => {
    if (newPassword.trim().length < 4) return show('Password must be at least 4 characters.', 'error');
    setBusy(true);
    const r = await accessService.changePassword(tournamentId, newPassword.trim());
    setBusy(false);
    if (r.error) return show(r.error, 'error');
    setNewPassword('');
    show('Password changed — existing operator sessions keep their access', 'success');
  };

  const toggleLock = async () => {
    setBusy(true);
    const r = await accessService.lockTournament(tournamentId, !locked);
    setBusy(false);
    if (r.error) return show(r.error, 'error');
    show(locked ? 'Tournament unlocked' : 'Tournament locked — no further changes can be saved', 'success');
    onChanged();
  };

  const revoke = async () => {
    if (!confirmRevoke) return;
    const r = await accessService.revokeOperator(tournamentId, confirmRevoke.userId);
    if (r.error) return show(r.error, 'error');
    show(`${confirmRevoke.label || 'Operator'} access revoked`, 'success');
    onChanged();
  };

  const operators = members.filter((m) => m.role === 'operator');
  const owners = members.filter((m) => m.role === 'owner');

  return (
    <Card className="p-6 flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h2 className="font-display font-semibold text-ink flex items-center gap-2"><ShieldCheck size={17} /> Access</h2>
        <Badge tone={locked ? 'warning' : 'success'} dot>{locked ? 'Locked' : 'Open'}</Badge>
      </div>

      <div className="flex items-center gap-2">
        <div className="flex-1"><p className="text-xs text-muted mb-1">Tournament code</p><p className="font-display text-lg font-semibold tabular text-ink">{code}</p></div>
        <Button variant="secondary" size="sm" onClick={copy}><Copy size={14} /> Copy</Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end pt-4 border-t border-border">
        <Field label="Change operator password" hint="Existing operator sessions are unaffected">
          <Input type="text" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password" />
        </Field>
        <Button variant="secondary" disabled={busy} onClick={changePassword}><KeyRound size={15} /> Change</Button>
      </div>

      <div className="pt-4 border-t border-border">
        <p className="text-sm font-medium text-ink mb-1">Owners &amp; operators</p>
        <p className="text-xs text-muted mb-3">{owners.length} owner{owners.length !== 1 ? 's' : ''} · {operators.length} operator{operators.length !== 1 ? 's' : ''}</p>
        {members.length === 0 ? <p className="text-sm text-muted">No one else has access yet.</p> : (
          <ul className="flex flex-col gap-1.5">
            {members.map((m) => (
              <li key={m.userId} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                <span className="text-ink truncate">{m.label || (m.role === 'owner' ? 'Owner' : 'Operator')}{m.isMe ? ' (you)' : ''}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge tone={m.role === 'owner' ? 'accent' : 'default'}>{m.role}</Badge>
                  {m.role === 'operator' && (
                    <button onClick={() => setConfirmRevoke(m)} aria-label={`Revoke ${m.label}`} className="p-1 rounded-md text-muted hover:text-danger hover:bg-danger-dim"><Trash2 size={14} /></button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="pt-4 border-t border-border flex items-center justify-between">
        <div><p className="text-sm font-medium text-ink">{locked ? 'Unlock tournament' : 'Lock tournament'}</p><p className="text-xs text-muted">A locked tournament rejects every save, for every role, until unlocked.</p></div>
        <Button variant="secondary" disabled={busy} onClick={toggleLock}>{locked ? <LockOpen size={15} /> : <Lock size={15} />} {locked ? 'Unlock' : 'Lock'}</Button>
      </div>

      <ConfirmDialog open={!!confirmRevoke} onClose={() => setConfirmRevoke(null)} danger confirmLabel="Revoke access" title="Revoke operator access?"
        description={`${confirmRevoke?.label || 'This operator'} will immediately lose the ability to manage this tournament.`} onConfirm={revoke} />
    </Card>
  );
}
