import { getSport } from '@/data/sports';
import { sportTheme } from '@/data/sportTheme';
import type { SportId } from '@/types/sport';
import type { HTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';

export function Card({ className = '', interactive = false, children, ...rest }: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={`bg-surface border border-border rounded-card shadow-card ${interactive ? 'transition-all duration-200 hover:-translate-y-0.5 hover:shadow-raised hover:border-border-strong' : ''} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

type BadgeTone = 'default' | 'success' | 'warning' | 'danger' | 'accent';

export function Badge({
  tone = 'default',
  children,
  dot = false,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  dot?: boolean;
}) {
  const toneClasses: Record<BadgeTone, string> = {
    default: 'bg-black/5 text-ink/70',
    success: 'bg-success-dim text-success',
    warning: 'bg-warning-dim text-warning',
    danger: 'bg-danger-dim text-danger',
    accent: 'bg-accent-dim text-accent-ink',
  };
  const dotClasses: Record<BadgeTone, string> = {
    default: 'bg-ink/40',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-danger',
    accent: 'bg-accent',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${toneClasses[tone]}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${dotClasses[tone]}`} />}
      {children}
    </span>
  );
}

/** One source of truth for tournament/event status presentation. */
export function StatusBadge({ status }: { status: 'draft' | 'active' | 'completed' | string }) {
  if (status === 'completed') return <Badge tone="success" dot>Completed</Badge>;
  if (status === 'active') return <Badge tone="accent" dot>Active</Badge>;
  return <Badge dot>Draft</Badge>;
}

export function LiveDot({ label = 'LIVE' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-live">
      <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full rounded-full bg-live opacity-60 animate-ping" /><span className="relative inline-flex h-2 w-2 rounded-full bg-live" /></span>
      {label}
    </span>
  );
}

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: string; actions?: ReactNode; eyebrow?: string }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
      <div className="min-w-0">
        {eyebrow && <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent mb-1.5">{eyebrow}</p>}
        <h1 className="font-display text-2xl md:text-[28px] font-semibold tracking-tight text-ink">{title}</h1>
        {description && <p className="text-sm text-muted mt-1 max-w-2xl">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function StatCard({ icon, label, value, hint, tone = 'default' }: { icon: ReactNode; label: string; value: number | string; hint?: string; tone?: 'default' | 'live' | 'success' }) {
  const iconTone = tone === 'live' ? 'bg-live/10 text-live' : tone === 'success' ? 'bg-success-dim text-success' : 'bg-accent-dim text-accent';
  return (
    <div className="bg-surface border border-border rounded-card p-4 md:p-5 shadow-card">
      <div className="flex items-center gap-2.5">
        <span className={`h-8 w-8 rounded-[10px] flex items-center justify-center shrink-0 ${iconTone}`}>{icon}</span>
        <span className="text-[13px] font-medium text-muted leading-tight">{label}</span>
      </div>
      <p className="font-display text-[30px] leading-none font-semibold text-ink tabular mt-4">{value}</p>
      {hint && <p className="text-xs text-muted mt-2">{hint}</p>}
    </div>
  );
}

/** Section title row used above every group of content, so hierarchy is the same everywhere. */
export function SectionHeader({ title, description, action, count }: { title: string; description?: string; action?: ReactNode; count?: number }) {
  return (
    <div className="flex items-end justify-between gap-3 mb-3.5">
      <div className="min-w-0">
        <h2 className="font-display text-[15px] font-semibold text-ink flex items-center gap-2">
          {title}
          {count !== undefined && <span className="text-xs font-medium text-muted bg-black/5 rounded-full px-2 py-0.5 tabular">{count}</span>}
        </h2>
        {description && <p className="text-xs text-muted mt-0.5">{description}</p>}
      </div>
      {action && <div className="shrink-0 text-sm">{action}</div>}
    </div>
  );
}

/** A sport's emoji on its own colour tile — one consistent sport identity across the app. */
export function SportChip({ sportId, size = 'md' }: { sportId: SportId; size?: 'sm' | 'md' | 'lg' }) {
  const t = sportTheme(sportId);
  const sz = size === 'lg' ? 'h-11 w-11 text-[22px] rounded-xl' : size === 'sm' ? 'h-6 w-6 text-[13px] rounded-md' : 'h-8 w-8 text-[17px] rounded-lg';
  return <span aria-hidden className={`inline-flex items-center justify-center shrink-0 ${sz}`} style={{ background: t.tint }}>{getSport(sportId).icon}</span>;
}

const HUES = ['#2563EB', '#0D9488', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#4D7C0F', '#B45309'];
/** Initials avatar with a stable colour per name (no photos exist, so this is the participant's identity mark). */
export function Monogram({ name, size = 24 }: { name: string; size?: number }) {
  const clean = name.replace(/\(.*?\)/g, '').trim();
  const parts = clean.split(/[\s/&]+/).filter(Boolean);
  const initials = ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const bg = HUES[h % HUES.length];
  return <span aria-hidden className="inline-flex items-center justify-center rounded-full text-white font-semibold shrink-0" style={{ width: size, height: size, fontSize: size * 0.4, background: bg }}>{initials}</span>;
}

/** Wrapper for the row of filters above a list — compact inline controls instead of full-width stacked selects. */
export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2 mb-5 [&_select]:w-auto [&_select]:min-w-[9.5rem] [&_input]:w-auto">{children}</div>;
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton rounded ${className}`} aria-hidden />;
}

export function ProgressBar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="w-full">
      <div className="h-1.5 w-full rounded-full bg-black/[0.06] overflow-hidden">
        <div
          className="h-full rounded-full bg-accent transition-all duration-500 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-16 px-6">
      {icon && <div className="mb-4 text-ink/25">{icon}</div>}
      <h3 className="font-display text-lg font-medium text-ink">{title}</h3>
      {description && <p className="mt-1.5 text-sm text-muted max-w-sm">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-ink/80 mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted mt-1">{hint}</span>}
    </label>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  const { className = '', ...rest } = props;
  return (
    <input
      className={`w-full h-10 px-3 rounded-lg border border-border bg-white text-sm text-ink placeholder:text-muted/70 outline-none transition-shadow focus:shadow-ring focus:border-accent ${className}`}
      {...rest}
    />
  );
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { className = '', ...rest } = props;
  return (
    <textarea
      className={`w-full px-3 py-2 rounded-lg border border-border bg-white text-sm text-ink placeholder:text-muted/70 outline-none transition-shadow focus:shadow-ring focus:border-accent resize-none ${className}`}
      {...rest}
    />
  );
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const { className = '', children, ...rest } = props;
  return (
    <select
      className={`select-chevron w-full h-10 pl-3 rounded-lg border border-border bg-white text-sm text-ink outline-none transition-shadow focus:shadow-ring focus:border-accent ${className}`}
      {...rest}
    >
      {children}
    </select>
  );
}

export function SkeletonCard() {
  return (
    <div className="bg-surface border border-border rounded-card overflow-hidden" role="status" aria-label="Loading">
      <Skeleton className="h-1.5 w-full rounded-none" />
      <div className="p-5">
        <Skeleton className="h-4 w-2/3 mb-3" />
        <Skeleton className="h-3 w-1/2 mb-4" />
        <div className="flex gap-1.5 mb-4"><Skeleton className="h-8 w-8 rounded-lg" /><Skeleton className="h-8 w-8 rounded-lg" /></div>
        <Skeleton className="h-1.5 w-full rounded-full mb-4" />
        <Skeleton className="h-8 w-28 rounded-lg" />
      </div>
    </div>
  );
}
