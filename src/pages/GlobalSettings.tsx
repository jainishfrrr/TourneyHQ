import { useState } from 'react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Cloud, Database, Download, HardDrive, LogOut, Trash2 } from 'lucide-react';
import { storageService } from '@/services/storageService';
import { supabaseEnabled } from '@/services/supabaseClient';
import { accessService } from '@/services/authService';
import { buildDemoTournament } from '@/data/demoData';
import { Card, PageHeader } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Modal';
import { useToast } from '@/hooks/useToast';

export function GlobalSettings() {
  useDocumentTitle('Settings');
  const { show } = useToast();
  const [confirm, setConfirm] = useState(false);

  const exportData = () => {
    const blob = new Blob([storageService.exportAll()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tourneyhq-export.json';
    a.click();
    URL.revokeObjectURL(url);
    show('Export downloaded', 'success');
  };

  const signOut = async () => {
    await accessService.signOutDevice();
    show('Signed out of this device — reload to start a fresh session', 'success');
  };

  return (
    <div className="px-5 md:px-8 py-6 md:py-8 max-w-2xl mx-auto flex flex-col gap-5">
      <PageHeader eyebrow="System" title="Settings" description={supabaseEnabled ? 'Cloud sync is on for this deployment.' : 'Running on this device only — data stays in this browser.'} />
      {supabaseEnabled ? (
        <Card className="p-5">
          <div className="flex items-center gap-3 mb-3"><span className="h-9 w-9 rounded-lg bg-success-dim text-success flex items-center justify-center"><Cloud size={18} /></span><h2 className="font-display font-semibold text-ink">Cloud sync</h2></div>
          <p className="text-sm text-muted mb-4 max-w-prose">
            Tournaments are stored in Supabase and shared across devices. Access to each one comes from its code and
            password (or the owner key) — not from a normal account — so there's nothing to delete here per account.
          </p>
          <Button variant="secondary" onClick={signOut}><LogOut size={15} /> Sign out of this device</Button>
        </Card>
      ) : (
        <>
          <Card className="p-5">
            <div className="flex items-center gap-3 mb-3"><span className="h-9 w-9 rounded-lg bg-accent-dim text-accent-ink flex items-center justify-center"><HardDrive size={18} /></span><h2 className="font-display font-semibold text-ink">Data</h2></div>
            <p className="text-sm text-muted mb-4">Everything is stored in this browser (schema version 2). Older single-sport tournaments are migrated automatically.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={exportData}><Download size={15} /> Export JSON</Button>
              <Button variant="secondary" onClick={() => { storageService.seedDemoData(buildDemoTournament()); show('Demo tournament added', 'success'); }}><Database size={15} /> Add demo tournament</Button>
            </div>
          </Card>
          <Card className="p-5 border-danger/30 bg-gradient-to-b from-danger-dim/50 to-surface">
            <div className="flex items-center gap-3 mb-3"><span className="h-9 w-9 rounded-lg bg-danger-dim text-danger flex items-center justify-center"><Trash2 size={18} /></span><h2 className="font-display font-semibold text-danger">Danger zone</h2></div>
            <p className="text-sm text-muted mb-4">Delete every tournament stored in this browser.</p>
            <Button variant="danger" onClick={() => setConfirm(true)}>Delete all data</Button>
          </Card>
          <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} danger confirmLabel="Delete everything" title="Delete all data?"
            description="All tournaments, events, draws and results will be permanently removed." onConfirm={() => { storageService.clearAll(); show('All data deleted', 'success'); }} />
        </>
      )}
    </div>
  );
}
