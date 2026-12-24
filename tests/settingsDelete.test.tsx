/**
 * Settings → Delete tournament: the UI must wait for the server to confirm the
 * deletion before showing success or navigating, keep the tournament (and an
 * error message) on failure, and never submit twice. The real owner-only
 * enforcement is the delete_tournament() RPC (supabase/tests/run.mjs).
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, Outlet } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/hooks/useToast';

vi.mock('@/services/supabaseClient', () => ({ supabaseEnabled: true, supabase: null }));
vi.mock('@/hooks/useRole', () => ({
  useRole: () => ({ role: 'owner', members: [], isOwner: true, canOperate: true, loading: false, refresh: () => {} }),
}));

const { tournamentService } = await import('@/services/tournamentService');
const { SettingsPage } = await import('@/pages/tournament/SettingsPage');

const tournament: any = {
  id: 't1', schemaVersion: 3, name: 'Test Cup', description: '', location: '', startDate: '', endDate: '',
  sportIds: [], events: [], status: 'draft', isPublic: false, createdAt: 'now', updatedAt: 'now',
};

function renderSettings() {
  const Layout = () => <Outlet context={{ tournament, update: () => {}, updateEvent: () => {} }} />;
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={['/tournaments/t1/settings']}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/tournaments/t1/settings" element={<SettingsPage />} />
          </Route>
          <Route path="/tournaments" element={<p>TOURNAMENT LIST PAGE</p>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
}

const openDialog = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  return screen.getByRole('button', { name: 'Delete Tournament' });
};

beforeEach(() => { vi.restoreAllMocks(); });
afterEach(() => { cleanup(); });

describe('Settings delete tournament', () => {
  it('stays on the page, keeps the dialog open and shows the error when the deletion fails', async () => {
    const remove = vi.spyOn(tournamentService, 'remove').mockResolvedValue({ ok: false, error: 'Only the tournament owner can delete this tournament.' });
    renderSettings();
    fireEvent.click(openDialog());
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/only the tournament owner/i));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('TOURNAMENT LIST PAGE')).toBeNull();
    expect(screen.queryByText('Tournament deleted')).toBeNull();
    // retry is possible: the button is enabled again
    expect((screen.getByRole('button', { name: 'Delete Tournament' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('does not navigate or announce success until the server confirms, and blocks a second submission meanwhile', async () => {
    let finish!: (v: { ok: boolean }) => void;
    const remove = vi.spyOn(tournamentService, 'remove').mockImplementation(() => new Promise((res) => { finish = res; }));
    renderSettings();
    const btn = openDialog();
    fireEvent.click(btn);
    fireEvent.click(btn); // rapid double click
    fireEvent.click(btn);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Deleting…' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Deleting…' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText('TOURNAMENT LIST PAGE')).toBeNull();
    expect(screen.queryByText('Tournament deleted')).toBeNull();
    await act(async () => { finish({ ok: true }); });
    await waitFor(() => expect(screen.getByText('TOURNAMENT LIST PAGE')).toBeTruthy());
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('passes the trimmed-by-service reason through and succeeds → navigates to the list', async () => {
    const remove = vi.spyOn(tournamentService, 'remove').mockResolvedValue({ ok: true });
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.change(screen.getByPlaceholderText(/duplicate entry/i), { target: { value: 'Duplicate entry' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete Tournament' }));
    await waitFor(() => expect(screen.getByText('TOURNAMENT LIST PAGE')).toBeTruthy());
    expect(remove).toHaveBeenCalledWith('t1', 'Duplicate entry');
  });

  it('blocks an over-long reason in the UI without calling the service', async () => {
    const remove = vi.spyOn(tournamentService, 'remove').mockResolvedValue({ ok: true });
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.change(screen.getByPlaceholderText(/duplicate entry/i), { target: { value: 'x'.repeat(520) } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete Tournament' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/too long/i));
    expect(remove).not.toHaveBeenCalled();
  });
});
