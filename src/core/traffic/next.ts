import { median } from '../lists.ts';
import type { Plane } from '../scenario/scenario.ts';

/** What the next one of several flights gets. */

/** The next free callsign after this one. */
export function nextCallsign(like: string, callsigns: Iterable<string>): string {
  const taken = new Set([...callsigns, like]);
  let next = like;
  while (taken.has(next)) next = /\d/.test(next) ? withNextNumber(next) : withNextLetter(next);
  return next;
}

/** ABC12D counts up to ABC13D. */
const withNextNumber = (callsign: string): string => callsign.replace(/\d+(?=\D*$)/, (digits) => String(Number(digits) + 1).padStart(digits.length, '0'));

/** DEABC counts up to DEABD, and DEABZ to DEACA. */
function withNextLetter(callsign: string): string {
  const [start, last] = [callsign.slice(0, -1), callsign.slice(-1)];
  if (last === '') return 'A';
  return last === 'Z' ? `${withNextLetter(start)}A` : `${start}${String.fromCharCode(last.charCodeAt(0) + 1)}`;
}

/** Minutes between two flights where nothing else is usual. */
const USUAL_GAP = 3;

/** The minute for one more flight: after the last of these, by the usual time between two of them. */
export function nextStart(flights: readonly Plane[]): number {
  const starts = flights.map((p) => p.start).sort((a, b) => a - b);
  const gaps = starts.slice(1).map((start, i) => start - starts[i]);
  return starts.length === 0 ? 0 : starts[starts.length - 1] + (median(gaps) || USUAL_GAP);
}
