import { distance, type LatLon } from '../geo/coords.ts';
import { Lines } from '../geo/lines.ts';
import type { Taxi } from './ese.ts';
import { firstOf, lastOf, type End, type Junction, type Network } from './network.ts';

/** An end that stops just short of another one. */
export interface NearMiss {
  end: End;
  other: Junction;
  metres: number;
}

/** An end that touches a piece between two of its ends, where it was never split. */
export interface Unsplit {
  end: End;
  through: Taxi;
  /** The number of the point of `through` that comes before the place. */
  segment: number;
}

const looseEnds = (net: Network): Junction[] => [...net.junctions.values()].filter((j) => j.ends.length === 1);

/** Ends that belong to one piece only and have another end nearby. */
export function nearMisses(net: Network, within: number): NearMiss[] {
  const all = [...net.junctions.values()];
  if (all.length === 0) return [];
  const ends = new Lines(all[0], all.map((junction) => ({ junction, pts: [junction, junction] })));
  return looseEnds(net).flatMap((loose) => {
    const nearest = ends.near(loose, within).find((n) => n.line.junction !== loose);
    return nearest ? [{ end: loose.ends[0], other: nearest.line.junction, metres: nearest.metres }] : [];
  });
}

/** Ends that belong to one piece only and lie on another piece. */
export function unsplitJunctions(net: Network, within: number): Unsplit[] {
  const loose = looseEnds(net);
  if (loose.length === 0) return [];
  const pieces = new Lines<Taxi>(loose[0], net.taxis);
  const isAtEnd = (piece: Taxi, at: LatLon) => distance(at, firstOf(piece)) < within || distance(at, lastOf(piece)) < within;
  return loose.flatMap(({ ends: [end], ...place }) => {
    const touched = pieces.near(place, within).find(({ line, at }) => line !== end.piece && !isAtEnd(line, at));
    return touched ? [{ end, through: touched.line, segment: touched.segment }] : [];
  });
}
