import { useEffect } from 'react';

const BASE = 'TourneyHQ';

/** Sets the browser tab title (also what gets bookmarked/shared); restores the base title on unmount. */
export function useDocumentTitle(title?: string | null) {
  useEffect(() => {
    document.title = title ? `${title} · ${BASE}` : BASE;
    return () => { document.title = BASE; };
  }, [title]);
}
