import { angleBetween, bearing, distance, metresPerDegree, type LatLon } from '../geo/coords.ts';
import type { Exit } from './ese.ts';
import { lastOf } from './network.ts';
import type { Runway } from './sct.ts';

/** A runway in the direction that it is used in. */
export interface Direction {
  from: LatLon;
  to: LatLon;
}

export interface RunwayDirection extends Direction {
  /** The name of the runway in this direction. */
  runway: string;
}

/** Both directions of each runway. */
export const directionsOf = (runways: readonly Runway[]): RunwayDirection[] =>
  runways.flatMap(({ ends }) => ends.map((from, i) => ({ runway: from.name, from, to: ends[1 - i] })));

/** The direction in which an exit is used. */
export interface Landing extends Direction {
  runway: Runway;
}

const SAME_AIRPORT_METRES = 8000;

/** The runway end that an exit belongs to, or undefined if the .sct has no such runway nearby. */
export function runwayOf(exit: Exit, runways: readonly Runway[]): Landing | undefined {
  const [start] = exit.pts;
  if (!start) return undefined;
  const isMeant = (end: { name: string }) => end.name.toUpperCase() === exit.runway.toUpperCase();
  const away = ({ from }: Landing) => distance(from, start);
  const found = runways.flatMap((runway) => runway.ends.flatMap((from, i) => (isMeant(from) ? [{ from, to: runway.ends[1 - i], runway }] : [])));
  return found.filter((l) => away(l) < SAME_AIRPORT_METRES).sort((a, b) => away(a) - away(b))[0];
}

/** Where a point lies along a runway and how far to the right of it, in metres. */
export function alongRunway(from: LatLon, to: LatLon, p: LatLon): { along: number; right: number } {
  const scale = metresPerDegree(from.lat);
  const [ux, uy] = [(to.lon - from.lon) * scale.lon, (to.lat - from.lat) * scale.lat];
  const [px, py] = [(p.lon - from.lon) * scale.lon, (p.lat - from.lat) * scale.lat];
  const length = Math.hypot(ux, uy) || 1;
  return { along: (ux * px + uy * py) / length, right: (uy * px - ux * py) / length };
}

export type ExitSide = 'LEFT' | 'RIGHT';

/** The side that an exit leaves to, or null if it runs along the runway. */
export function sideOf(exit: Exit, from: LatLon, to: LatLon): ExitSide | null {
  const { right } = alongRunway(from, to, lastOf(exit));
  return Math.abs(right) < 5 ? null : right > 0 ? 'RIGHT' : 'LEFT';
}

/** The side that an exit of one of these runways leaves to. */
export function sideAt(exit: Exit, runways: readonly Runway[]): ExitSide | null {
  const landing = exit.pts.length > 1 ? runwayOf(exit, runways) : undefined;
  return landing ? sideOf(exit, landing.from, landing.to) : null;
}

/** Further away than this from every runway, nothing is an exit of one. */
const BESIDE_METRES = 500;

/** The runway that an exit drawn like this is for. Of its two directions, it is the one that the exit begins in. */
export function runwayForExit(pts: readonly LatLon[], runways: readonly Runway[]): { runway: string; side: ExitSide } | null {
  const away = ({ ends }: Runway) => {
    const { along, right } = alongRunway(...ends, pts[0]);
    return Math.abs(right) + Math.max(0, -along, along - distance(...ends));
  };
  const [nearest] = runways.toSorted((a, b) => away(a) - away(b));
  if (!nearest || away(nearest) > BESIDE_METRES) return null;
  const isForward = angleBetween(bearing(...nearest.ends), bearing(pts[0], pts[1])) <= 90;
  const [from, to] = isForward ? nearest.ends : nearest.ends.toReversed();
  return { runway: from.name, side: alongRunway(from, to, pts[pts.length - 1]).right > 0 ? 'RIGHT' : 'LEFT' };
}
