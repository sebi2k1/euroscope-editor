import { FASTEST } from './performance.ts';

/** Nobody flies slower than this many knots, or outside of these hundredths of the speed of sound. */
const SLOWEST = 20;
const MACH = { least: 10, most: 250 };

/** A speed of a performance table the way people write it: 250, or M.78. */
export const speedText = (speed: number): string => (speed > 0 ? String(speed) : `M${(-speed / 100).toFixed(2).replace(/^0/, '')}`);

/** Reads what a person wrote for a speed: 250, .78, M.78 or M078. */
export function speedIn(text: string): number | undefined {
  const value = text.replace(/\s|kt/gi, '').replace(',', '.').toUpperCase();
  const mach = machIn(value);
  if (mach !== undefined) return mach >= MACH.least && mach <= MACH.most ? -mach : undefined;
  const knots = /^\d{2,3}$/.test(value) ? Number(value) : NaN;
  return knots >= SLOWEST && knots <= FASTEST ? knots : undefined;
}

function machIn(value: string): number | undefined {
  if (/^M?\d?\.\d{1,2}$/.test(value)) return Math.round(Number(value.replace('M', '')) * 100);
  return /^M\d{2,3}$/.test(value) ? Number(value.slice(1)) : undefined;
}
