import { FOOT } from '../geo/units.ts';
import type { Performance, Phase, Row } from '../scenario/performance.ts';

/** How fast a type really flies at an altitude. */

const SEA_LEVEL_KELVIN = 288.15;
/** Knots, at sea level. */
const SPEED_OF_SOUND = 661.4786;
const TROPOPAUSE_METRES = 11_000;

/** Knots of true speed in the standard atmosphere, for an indicated speed or a Mach number as a row has it. */
export function trueSpeed(speed: number, feet: number): number {
  const metres = feet * FOOT;
  const kelvin = Math.max(SEA_LEVEL_KELVIN - 0.0065 * metres, 216.65);
  const sound = SPEED_OF_SOUND * Math.sqrt(kelvin / SEA_LEVEL_KELVIN);
  if (speed < 0) return (-speed / 100) * sound;
  const pressure = metres < TROPOPAUSE_METRES ? (kelvin / SEA_LEVEL_KELVIN) ** 5.25588 : 0.223361 * Math.exp((TROPOPAUSE_METRES - metres) / 6341.62);
  const impact = ((1 + 0.2 * (speed / SPEED_OF_SOUND) ** 2) ** 3.5 - 1) / pressure;
  return Math.sqrt(5 * ((impact + 1) ** (2 / 7) - 1)) * sound;
}

/** The value of a column at an altitude. Between two levels it changes evenly. */
function valueAt(rows: Performance, feet: number, value: (row: Row) => number): number {
  const level = feet / 100;
  const next = rows.findIndex((r) => r.level >= level);
  if (next <= 0) return value(rows[next < 0 ? rows.length - 1 : 0]);
  const [a, b] = [rows[next - 1], rows[next]];
  return value(a) + ((value(b) - value(a)) * (level - a.level)) / (b.level - a.level);
}

const known = new WeakMap<Performance, Map<string, number>>();

/**
 * Knots of true speed at an altitude, to the nearest 50 feet. `faster` is what the pilot flies above the usual
 * indicated speed. Many flights ask for the same ones, so they are kept.
 */
export function speedAt(rows: Performance, phase: Phase, feet: number, faster = 0): number {
  const speeds = known.get(rows) ?? new Map<string, number>();
  known.set(rows, speeds);
  const near = Math.round(feet / 50) * 50;
  const key = `${phase} ${near} ${faster}`;
  const speed = speeds.get(key) ?? valueAt(rows, near, (r) => trueSpeed(flownSpeed(r[phase], faster), near));
  speeds.set(key, speed);
  return speed;
}

/** Whether a flight that keeps a Mach number is also faster isn't documented. Here it isn't. Nobody is slower than half as fast as usual. */
const flownSpeed = (speed: number, faster: number): number => (speed > 0 ? Math.max(speed / 2, speed + faster) : speed);

/** The highest rate in feet a minute. */
export const rateAt = (rows: Performance, way: 'up' | 'down', feet: number): number => valueAt(rows, feet, (r) => r[way]);

/** The simulator lands at two thirds of the lowest descent speed. Its author said so in 2014: https://forums.vatsim.net/topic/15777-simulator-speed-mode-not-properly-set */
export const landingSpeed = (rows: Performance): number => (Math.abs(rows[0].descent) * 2) / 3;

/** Without an IASVARIATION line, a pilot flies up to a twentieth of the lowest cruise speed faster or slower than the table. */
export const usualVariation = (rows: Performance): number => Math.round(Math.abs(rows[0].cruise) / 20);
