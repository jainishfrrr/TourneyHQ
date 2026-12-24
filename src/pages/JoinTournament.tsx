import { useState } from 'react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useNavigate } from 'react-router-dom';
import { KeyRound, Trophy, Eye } from 'lucide-react';
import { accessService } from '@/services/authService';
import { supabaseEnabled } from '@/services/supabaseClient';
import { Card, Field, Input } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/hooks/useToast';

/** Tournament-scoped access: code + password → OPERATOR role. Code alone → read-only view.
 *  No normal user account is ever required — see authService.ts. */
export function JoinTournament() {
  useDocumentTitle('Access a tournament');
  const navigate = useNavigate();
  const { show } = useToast();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'join' | 'view' | null>(null);

  const join = async () => {
    if (!code.trim() || !password.trim()) return show('Enter the tournament code and password.', 'error');
    setBusy('join');
    const r = await accessService.joinTournament(code, password);
    setBusy(null);
    if (r.error || !r.data) return show(r.error ?? 'Could not join.', 'error');
    show('Access granted', 'success');
    navigate(`/tournaments/${r.data}`);
  };

  const view = async () => {
    if (!code.trim()) return show('Enter a tournament code.', 'error');
    setBusy('view');
    const r = await accessService.resolveCode(code);
    setBusy(null);
    if (r.error || !r.data) return show(r.error ?? 'Tournament code not found.', 'error');
    navigate(`/tournaments/${r.data}`);
  };

  if (!supabaseEnabled) {
    return (
      <div className="px-5 py-16 max-w-md mx-auto text-center">
        <div className="h-14 w-14 rounded-2xl bg-black/5 flex items-center justify-center mx-auto mb-4"><Trophy size={26} className="text-ink/30" strokeWidth={1.5} /></div>
        <p className="font-display font-semibold text-ink">Cloud access isn't set up</p>
        <p className="text-sm text-muted mt-1">This deployment is running locally — every tournament is already yours on this device.</p>
      </div>
    );
  }

  return (
    <div className="px-5 py-10 sm:py-14 max-w-md mx-auto">
      <div className="text-center mb-6">
        <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-brand to-brand-deep text-white flex items-center justify-center mx-auto mb-4 shadow-raised"><KeyRound size={22} /></div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent mb-1.5">Join</p>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">Access a tournament</h1>
        <p className="text-sm text-muted mt-1">Enter the code an organizer shared with you.</p>
      </div>
      <Card className="p-5 sm:p-6 flex flex-col gap-4 shadow-raised">
        <Field label="Tournament code"><Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="AHM-2026-X7K9" className="uppercase tabular" onKeyDown={(e) => e.key === 'Enter' && join()} /></Field>
        <Field label="Password" hint="Leave blank to just view the tournament read-only">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Operator password" onKeyDown={(e) => e.key === 'Enter' && join()} />
        </Field>
        <Button size="lg" onClick={join} disabled={busy !== null}>{busy === 'join' ? 'Checking…' : 'Get access'}</Button>
        <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-muted"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
        <button onClick={view} disabled={busy !== null} className="h-10 rounded-lg border border-border text-sm font-medium text-ink/80 hover:bg-canvas hover:text-ink flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors">
          <Eye size={14} /> {busy === 'view' ? 'Opening…' : 'Just view this tournament'}
        </button>
      </Card>
    </div>
  );
}
