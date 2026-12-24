import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Download, Globe, QrCode as QrCodeIcon, Share2 } from 'lucide-react';
import type { Tournament } from '@/types/tournament';
import { cloudStore } from '@/services/cloudStore';
import { Card, Badge } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/hooks/useToast';

/**
 * Owner-only sharing UI. The QR code and every link here encode ONLY the
 * public tournament URL (`/tournament/:code`) — never the operator/owner
 * password, never a secret of any kind. There is no code path in this
 * component that reads or displays a password.
 */
export function SharingPanel({ tournament, onChange }: { tournament: Tournament; onChange: (t: Tournament) => void }) {
  const { show } = useToast();
  const tournamentId = tournament.id;
  const tournamentName = tournament.name;
  const code = cloudStore.getCode(tournamentId) ?? '';
  const publicUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/tournament/${code}`;
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [qrPng, setQrPng] = useState<string | null>(null);

  useEffect(() => {
    if (!code) return;
    let cancelled = false;
    QRCode.toString(publicUrl, { type: 'svg', margin: 1, width: 192 }).then((svg) => { if (!cancelled) setQrSvg(svg); });
    QRCode.toDataURL(publicUrl, { margin: 1, width: 512 }).then((png) => { if (!cancelled) setQrPng(png); });
    return () => { cancelled = true; };
  }, [publicUrl, code]);

  const copyCode = () => { navigator.clipboard?.writeText(code); show('Code copied', 'success'); };
  const copyLink = () => { navigator.clipboard?.writeText(publicUrl); show('Public link copied', 'success'); };

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: tournamentName, text: `Follow ${tournamentName} live on TourneyHQ`, url: publicUrl });
        return;
      } catch {
        // user cancelled or share unsupported — fall through to clipboard
      }
    }
    copyLink();
  };

  const downloadQr = () => {
    if (!qrPng) return;
    const a = document.createElement('a');
    a.href = qrPng;
    a.download = `${tournamentName.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'tournament'}-qr.png`;
    a.click();
  };

  const toggleDiscovery = () => {
    onChange({ ...tournament, isPublic: !tournament.isPublic });
    show(tournament.isPublic ? 'Removed from public discovery' : 'Listed in public discovery', 'success');
  };

  if (!code) return null;

  return (
    <Card className="p-6 flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h2 className="font-display font-semibold text-ink flex items-center gap-2"><Share2 size={17} /> Share</h2>
        <Badge>Anyone with the link · read-only</Badge>
      </div>

      <div className="flex items-center justify-between gap-4 rounded-card border border-border px-4 py-3">
        <div className="flex items-start gap-2.5">
          <Globe size={16} className="text-muted mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium text-ink">List in public discovery</p>
            <p className="text-xs text-muted mt-0.5">
              {tournament.isPublic
                ? 'Anyone can find this tournament by searching its name or city on the Dashboard.'
                : 'Unlisted — only people with the link or QR code above can open it. The link itself always works either way.'}
            </p>
          </div>
        </div>
        <button
          role="switch"
          aria-checked={!!tournament.isPublic}
          aria-label="List in public discovery"
          onClick={toggleDiscovery}
          className={`relative shrink-0 w-11 h-6 rounded-full transition-colors ${tournament.isPublic ? 'bg-accent' : 'bg-black/15'}`}
        >
          <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${tournament.isPublic ? 'translate-x-5' : ''}`} />
        </button>
      </div>

      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0"><p className="text-xs text-muted mb-1">Tournament code</p><p className="font-display text-lg font-semibold tabular text-ink">{code}</p></div>
        <Button variant="secondary" size="sm" onClick={copyCode}><Copy size={14} /> Copy</Button>
      </div>

      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0"><p className="text-xs text-muted mb-1">Public link</p><p className="text-sm text-ink truncate">{publicUrl}</p></div>
        <Button variant="secondary" size="sm" onClick={copyLink}><Copy size={14} /> Copy</Button>
      </div>

      <div className="flex items-center gap-3">
        <Button onClick={share}><Share2 size={15} /> Share link</Button>
        <Button variant="secondary" disabled={!qrPng} onClick={downloadQr}><Download size={15} /> Download QR</Button>
      </div>

      <div className="pt-4 border-t border-border flex flex-col items-center gap-2">
        <p className="text-xs text-muted flex items-center gap-1.5"><QrCodeIcon size={14} /> Scan to open the public tournament page</p>
        {qrSvg ? (
          <div className="rounded-card border border-border p-3 bg-white" dangerouslySetInnerHTML={{ __html: qrSvg }} />
        ) : (
          <div className="h-48 w-48 rounded-card border border-border bg-canvas animate-pulse" />
        )}
        <p className="text-xs text-muted/70">Contains only the public link above — never the operator password.</p>
      </div>
    </Card>
  );
}
