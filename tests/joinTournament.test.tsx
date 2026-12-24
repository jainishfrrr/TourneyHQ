/** Join tournament (cloud mode): code + password → operator access; code only → read-only view. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/hooks/useToast';

const join = vi.fn();
const resolve = vi.fn();
vi.mock('@/services/supabaseClient', () => ({ supabaseEnabled: true, supabase: {} }));
vi.mock('@/services/authService', () => ({ accessService: { joinTournament: (...a: unknown[]) => join(...a), resolveCode: (...a: unknown[]) => resolve(...a) } }));

import { JoinTournament } from '@/pages/JoinTournament';

function Where() { return <p data-testid="where">{useLocation().pathname}</p>; }
const renderJoin = () => render(
  <ToastProvider><MemoryRouter initialEntries={['/join']}>
    <Routes><Route path="/join" element={<JoinTournament />} /><Route path="*" element={<Where />} /></Routes>
  </MemoryRouter></ToastProvider>
);
beforeEach(() => { join.mockReset(); resolve.mockReset(); });
afterEach(cleanup);

describe('Join tournament', () => {
  it('refuses to submit without a code or password and never calls the backend', async () => {
    const user = userEvent.setup();
    renderJoin();
    await user.click(screen.getByRole('button', { name: 'Get access' }));
    await screen.findByText('Enter the tournament code and password.');
    await user.type(screen.getByLabelText(/Tournament code/), 'ABC-1');
    await user.click(screen.getByRole('button', { name: 'Get access' }));
    expect(join).not.toHaveBeenCalled();
  });

  it('valid code + password calls joinTournament and opens the tournament', async () => {
    join.mockResolvedValue({ data: 'tid-1' });
    const user = userEvent.setup();
    renderJoin();
    await user.type(screen.getByLabelText(/Tournament code/), 'ABC-2026-X7K9');
    await user.type(screen.getByLabelText(/Password/), 'secret1');
    await user.click(screen.getByRole('button', { name: 'Get access' }));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/tournaments/tid-1'));
    expect(join).toHaveBeenCalledWith('ABC-2026-X7K9', 'secret1');
  });

  it('a wrong password shows the server error and stays on the form', async () => {
    join.mockResolvedValue({ error: 'Invalid code or password' });
    const user = userEvent.setup();
    renderJoin();
    await user.type(screen.getByLabelText(/Tournament code/), 'ABC-2026-X7K9');
    await user.type(screen.getByLabelText(/Password/), 'nope');
    await user.click(screen.getByRole('button', { name: 'Get access' }));
    await screen.findByText('Invalid code or password');
    expect(screen.queryByTestId('where')).toBeNull();
  });

  it('"Just view" resolves the code without a password (read-only) and Enter submits', async () => {
    resolve.mockResolvedValue({ data: 'tid-2' });
    const user = userEvent.setup();
    renderJoin();
    await user.type(screen.getByLabelText(/Tournament code/), 'ABC-2026-X7K9');
    await user.click(screen.getByRole('button', { name: /Just view this tournament/ }));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/tournaments/tid-2'));
    expect(join).not.toHaveBeenCalled();
    cleanup();
    join.mockResolvedValue({ data: 'tid-3' });
    renderJoin();
    fireEvent.change(screen.getByLabelText(/Tournament code/), { target: { value: 'Q' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'pw12' } });
    fireEvent.keyDown(screen.getByLabelText(/Password/), { key: 'Enter' });
    await waitFor(() => expect(join).toHaveBeenCalledWith('Q', 'pw12'));
  });
});
