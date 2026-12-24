import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App';
import { ErrorBoundary } from '../src/components/ui/ErrorBoundary';
import { Bracket } from '../src/components/bracket/Bracket';
import { buildDemoTournament } from '../src/data/demoData';
import { useDocumentTitle } from '../src/hooks/useDocumentTitle';

beforeEach(() => { localStorage.clear(); Element.prototype.scrollTo = () => {}; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); document.title = ''; });

function Boom(): never { throw new Error('kaboom'); }

describe('ErrorBoundary', () => {
  it('shows a recoverable screen instead of a blank page, and can retry', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let fail = true;
    function Maybe() { if (fail) throw new Error('kaboom'); return <p>recovered</p>; }
    render(<ErrorBoundary><Maybe /></ErrorBoundary>);
    expect(screen.getByRole('alert').textContent).toMatch(/Something went wrong/);
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('recovered')).toBeTruthy();
  });
  it('renders children untouched when nothing fails', () => {
    render(<ErrorBoundary><p>fine</p></ErrorBoundary>);
    expect(screen.getByText('fine')).toBeTruthy();
    void Boom;
  });
});

describe('routing', () => {
  it('unknown URLs show a real 404 page instead of silently redirecting', async () => {
    window.history.pushState({}, '', '/this/does/not/exist');
    render(<App />);
    expect(await screen.findByText('Page not found')).toBeTruthy();
    expect(document.title).toBe('Page not found · TourneyHQ');
  });
  it('sets and restores the document title', () => {
    function T() { useDocumentTitle('Demo cup'); return null; }
    const { unmount } = render(<MemoryRouter><T /></MemoryRouter>);
    expect(document.title).toBe('Demo cup · TourneyHQ');
    unmount();
    expect(document.title).toBe('TourneyHQ');
  });
});

describe('Bracket round navigation', () => {
  it('offers one jump button per round and scrolls the bracket viewport', () => {
    const demo = buildDemoTournament();
    const ev = demo.events.find((e) => new Set(e.matches.map((m) => m.round)).size > 2)!;
    const scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo as never;
    render(<Bracket event={ev} />);
    const nav = screen.getByRole('navigation', { name: 'Jump to round' });
    const buttons = nav.querySelectorAll('button');
    expect(buttons.length).toBe(new Set(ev.matches.map((m) => m.round)).size);
    fireEvent.click(buttons[buttons.length - 1]);
    expect(scrollTo).toHaveBeenCalled();
    expect(scrollTo.mock.calls[0][0].left).toBeGreaterThan(0);
  });
});
