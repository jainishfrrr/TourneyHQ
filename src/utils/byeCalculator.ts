export function nextPowerOfTwo(n: number): number {
  if (n <= 2) return 2;
  return Math.pow(2, Math.ceil(Math.log2(n)));
}

export function isPowerOfTwo(n: number): boolean {
  return n >= 2 && (n & (n - 1)) === 0;
}

export interface BracketShape {
  bracketSize: number;
  byeCount: number;
  roundCount: number;
  totalMatches: number;
}

export function calculateBracketShape(participantCount: number): BracketShape {
  const bracketSize = nextPowerOfTwo(Math.max(participantCount, 2));
  const byeCount = bracketSize - participantCount;
  const roundCount = Math.log2(bracketSize);
  const totalMatches = bracketSize - 1;
  return { bracketSize, byeCount, roundCount, totalMatches };
}

/**
 * Standard tournament seeding order (used by most professional bracket
 * software) — spreads bye/low seeds so top seeds avoid meeting early and
 * BYEs are distributed rather than clustered.
 * Returns an array of 1-indexed seed numbers in bracket-slot order.
 */
export function seedOrder(size: number): number[] {
  if (size === 1) return [1];
  const prev = seedOrder(size / 2);
  const result: number[] = [];
  for (const seed of prev) {
    result.push(seed);
    result.push(size + 1 - seed);
  }
  return result;
}

export function roundName(roundIndex: number, roundCount: number): string {
  const fromEnd = roundCount - roundIndex; // 1 = final
  if (fromEnd === 1) return 'Final';
  if (fromEnd === 2) return 'Semi Final';
  if (fromEnd === 3) return 'Quarter Final';
  const size = Math.pow(2, fromEnd);
  return `Round of ${size}`;
}
