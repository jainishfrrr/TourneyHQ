import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

export interface Crumb {
  label: string;
  to?: string;
}

/** Always answers "where am I?": Tournaments / Tournament / Sport / Event / Round. */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-xs text-muted">
      {items.map((c, i) => (
        <Fragment key={i}>
          {i > 0 && <ChevronRight size={12} className="text-ink/25" />}
          {c.to && i < items.length - 1 ? (
            <Link to={c.to} className="hover:text-ink transition-colors">{c.label}</Link>
          ) : (
            <span className={i === items.length - 1 ? 'text-ink/80 font-medium' : ''}>{c.label}</span>
          )}
        </Fragment>
      ))}
    </nav>
  );
}
