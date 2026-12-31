import { MILE } from '../core/geo/units.ts';

/** How the app writes numbers. */

export const metres = (m: number): string => (m < 100 ? `${m.toFixed(1)} m` : `${Math.round(m).toLocaleString('en').replace(/,/g, ' ')} m`);

/** Metres, or nautical miles from one mile on. */
export const farAway = (m: number): string => (m < MILE ? metres(m) : `${(m / MILE).toFixed(2)} nm`);

/** A direction in three digits. */
export const heading = (degrees: number): string => String(Math.round(degrees) % 360).padStart(3, '0');

/** An altitude in hundreds of feet, in three digits. */
export const level = (feet: number): string => String(Math.round(feet / 100)).padStart(3, '0');

export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
