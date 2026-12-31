import { bearing, between, distance, isSamePlace, nearestOnSegment, type LatLon } from './coords.ts';

/** Lines of several points, measured along their course in metres. */

type Path = readonly LatLon[];

interface Stretch {
  a: LatLon;
  b: LatLon;
  /** The number of `b`. */
  next: number;
  /** The way from the start of the line to `a`. */
  before: number;
  length: number;
}

function* stretches(pts: Path): Generator<Stretch> {
  let before = 0;
  for (let next = 1; next < pts.length; next++) {
    const [a, b] = [pts[next - 1], pts[next]];
    const length = distance(a, b);
    yield { a, b, next, before, length };
    before += length;
  }
}

export function pathLength(pts: Path): number {
  let sum = 0;
  for (const { length } of stretches(pts)) sum += length;
  return sum;
}

/** Places along a line from its start to its end, no further than `step` from each other. */
export function* along(pts: Path, step = 5): Generator<{ at: LatLon; metres: number; way: number }> {
  for (const { a, b, next, before, length } of stretches(pts)) {
    const way = bearing(a, b);
    const steps = Math.max(1, Math.ceil(length / step));
    if (next === 1) yield { at: a, metres: 0, way };
    for (let n = 1; n <= steps; n++) yield { at: between(a, b, n / steps), metres: before + (length * n) / steps, way };
  }
}

/** The part of a line between two distances from its start. */
export function partOf(pts: Path, from: number, to: number): LatLon[] {
  const found: LatLon[] = [];
  for (const { a, b, before, length } of stretches(pts)) {
    if (length === 0 || before + length < from || before > to) continue;
    const ends = [between(a, b, Math.max(0, (from - before) / length)), between(a, b, Math.min(1, (to - before) / length))];
    for (const end of ends) if (found.length === 0 || !isSamePlace(found[found.length - 1], end)) found.push(end);
  }
  return found;
}

/** A place on a line, and the direction of the line there. */
export interface OnLine {
  at: LatLon;
  heading: number;
  /** The way from the start of the line. */
  from: number;
  /** The number of the point that comes next. */
  next: number;
}

/** The place this far along a line. Beyond an end it is that end. */
export function placeOnLine(pts: Path, metres: number): OnLine | undefined {
  let found: OnLine | undefined;
  for (const { a, b, next, before, length } of stretches(pts)) {
    if (length === 0 && found) continue;
    const part = length === 0 ? 0 : Math.min(1, Math.max(0, (metres - before) / length));
    found = { at: between(a, b, part), heading: bearing(a, b), from: before + part * length, next };
    if (length > 0 && metres <= before + length) break;
  }
  return found;
}

export const placeAt = (pts: Path, metres: number): LatLon => placeOnLine(pts, metres)?.at ?? pts[0];

export const halfwayAlong = (pts: Path): LatLon => placeAt(pts, pathLength(pts) / 2);

/** The place on a line that is nearest to `p`, and how far away it is. */
export function nearestOnLine(p: LatLon, pts: Path): (OnLine & { away: number }) | undefined {
  let best: (OnLine & { away: number }) | undefined;
  for (const { a, b, next, before, length } of stretches(pts)) {
    if (length === 0) continue;
    const { at, part, metres } = nearestOnSegment(p, a, b);
    if (!best || metres < best.away) best = { at, heading: bearing(a, b), from: before + part * length, next, away: metres };
  }
  return best;
}
