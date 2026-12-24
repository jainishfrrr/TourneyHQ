import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ScoreEntry } from '../src/components/match/ScoreEntry';
import { getSport } from '../src/data/sports';

afterEach(cleanup);
const badminton = getSport('badminton').scoring;
const setup = (onSubmit = vi.fn()) => {
  render(<ScoreEntry scoring={badminton} nameA="Asha" nameB="Bela" onSubmit={onSubmit} />);
  return onSubmit;
};
const scoreboard = () => screen.getByLabelText('Scoreboard');
const type = (label: RegExp | string, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });

describe('ScoreEntry — courtside scoring UI', () => {
  it('starts at 0–0 with Save disabled and a rules hint', () => {
    setup();
    expect(within(scoreboard()).getAllByText('0')).toHaveLength(2);
    expect((screen.getByRole('button', { name: 'Save result' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Best of 3/)).toBeTruthy();
  });

  it('the +1 / −1 steppers change the point count and never go below zero', () => {
    setup();
    const add = screen.getAllByRole('button', { name: /Add one point/ })[0];
    fireEvent.click(add); fireEvent.click(add); fireEvent.click(add);
    expect((screen.getByLabelText('Asha Game 1') as HTMLInputElement).value).toBe('3');
    const minus = screen.getAllByRole('button', { name: /Remove one point/ })[0];
    for (let i = 0; i < 5; i++) fireEvent.click(minus);
    expect((screen.getByLabelText('Asha Game 1') as HTMLInputElement).value).toBe('0');
  });

  it('tally counts only decided games; the winner comes from the engine and enables Save', () => {
    const onSubmit = setup();
    type('Asha Game 1', '21'); type('Bela Game 1', '15');
    expect(within(scoreboard()).getByText('1')).toBeTruthy();           // Asha 1 game
    fireEvent.click(screen.getByRole('button', { name: /Add game/ }));
    type('Asha Game 2', '21'); type('Bela Game 2', '10');
    expect(within(scoreboard()).getByText('2')).toBeTruthy();           // Asha 2 games → match won
    expect(screen.getByText(/Winner: Asha/)).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Save result' }) as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    expect(onSubmit).toHaveBeenCalledWith({ games: [{ a: 21, b: 15 }, { a: 21, b: 10 }] });
  });

  it('an invalid game score is reported and cannot be saved (rules still come from the engine)', () => {
    const onSubmit = setup();
    type('Asha Game 1', '21'); type('Bela Game 1', '20'); // 21–20 is not a legal badminton game
    expect((screen.getByRole('button', { name: 'Save result' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/not valid/i)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('ignores non-numeric input', () => {
    setup();
    type('Asha Game 1', 'abc');
    expect((screen.getByLabelText('Asha Game 1') as HTMLInputElement).value).toBe('');
  });
});
