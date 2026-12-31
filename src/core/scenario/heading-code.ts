/**
 * The heading in an `@` line is part of a number that also holds pitch and bank, as VATSIM's position updates have it.
 * It counts in steps of 360/1024 degrees and stands above two other bits.
 */

const STEPS = 1024;
const MASK = STEPS - 1;
const BELOW = 2;

export const headingOf = (code: number): number => (((code >>> BELOW) & MASK) * 360) / STEPS;

/** The number for a heading. All else that `old` holds stays in it. */
export function headingCode(degrees: number, old = 0): number {
  const steps = Math.floor(((((degrees % 360) + 360) % 360) * STEPS) / 360) & MASK;
  return ((old & ~(MASK << BELOW)) | (steps << BELOW)) >>> 0;
}
