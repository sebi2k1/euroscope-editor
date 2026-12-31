import { bearing, distance, nearestOnSegment, towards, type LatLon } from '../geo/coords.ts';
import { Lines } from '../geo/lines.ts';
import { along, pathLength } from '../geo/path.ts';
import { isForVehicles } from '../sector/ese.ts';
import type { Network } from '../sector/network.ts';
import type { Runway } from '../sector/sct.ts';
import type { OsmItem } from './items.ts';

/** How close things of the network and of OpenStreetMap have to be to each other to be the same. All in metres. */

/** Lines closer than this are the same taxiway. */
export const SAME_LINE = 12;
/** A holding point may be this far from the other one, and a stand from an end point that has another name. */
export const SAME_PLACE = 15;
/** An end this close to a line is on it. */
export const ON = 2;
/** A shorter stretch isn't worth telling. Where taxiways meet, pieces go by either name. */
export const LEAST_STRETCH = 40;
/** The line to a stand ends where the nose wheel of some aircraft stops. Others stop further on. */
const FURTHER = 30;

type Course = { pts: readonly LatLon[] };
type Stretch = [from: number, to: number];

/** All that a taxiway of OpenStreetMap can lie on. What goes along the runway belongs to that, not to a taxiway. */
export const taxiableLines = (net: Network, runways: readonly Runway[], at: LatLon): Lines<Course> =>
  new Lines<Course>(at, [...net.taxis.filter((piece) => !isForVehicles(piece)), ...net.exits, ...runways.map((r) => ({ pts: r.ends }))]);

/** From where to where a line runs alone, in metres from its start. */
export function gapsOf(pts: readonly LatLon[], isCovered: (p: { at: LatLon; way: number }) => boolean, step?: number): Stretch[] {
  const gaps: Stretch[] = [];
  let isOpen = false;
  for (const p of along(pts, step)) {
    const isAlone = !isCovered(p);
    if (isAlone && isOpen) gaps[gaps.length - 1][1] = p.metres;
    else if (isAlone) gaps.push([p.metres, p.metres]);
    isOpen = isAlone;
  }
  return gaps;
}

/** The stretches of a line that are missing among others. A short one only counts if it is all of the line. */
export function missingStretches(pts: readonly LatLon[], others: Lines<Course>): Stretch[] {
  const least = Math.min(LEAST_STRETCH, Math.max(1, pathLength(pts) - 0.01));
  return gapsOf(pts, ({ at }) => others.has(at, SAME_LINE)).filter(([from, to]) => to - from >= least);
}

/** The angle between two lines, whichever way they go. */
export const angleBetweenLines = (a: number, b: number): number => 90 - Math.abs(90 - (Math.abs(a - b) % 180));

export interface Nearest {
  item: OsmItem;
  metres: number;
}

export function nearestItem(p: LatLon, items: readonly OsmItem[]): Nearest | undefined {
  let nearest: Nearest | undefined;
  for (const item of items) {
    // Most are far away, which takes less to see.
    if (nearest && distance(p, item.pts[0]) > nearest.metres + 300) continue;
    const metres = distanceTo(p, item);
    if (!nearest || metres < nearest.metres) nearest = { item, metres };
  }
  return nearest;
}

/** How far a place is from an object, wherever on it. */
export function distanceTo(p: LatLon, item: OsmItem): number {
  if (item.closed && isInside(p, item.pts)) return 0;
  const line = wholeLine(item);
  return line.slice(1).reduce((least, b, i) => Math.min(least, nearestOnSegment(p, line[i], b).metres), distance(p, line[0]));
}

function wholeLine({ kind, pts, closed }: OsmItem): LatLon[] {
  if (closed) return [...pts, pts[0]];
  if (kind !== 'stand' || pts.length < 2) return pts;
  const [before, last] = pts.slice(-2);
  return [...pts, towards(last, bearing(before, last), FURTHER)];
}

/** Counts how often a line from the place to the east crosses the outline. */
function isInside(p: LatLon, outline: readonly LatLon[]): boolean {
  const crossed = outline.filter((a, i) => {
    const b = outline.at(i - 1)!;
    return a.lat > p.lat !== b.lat > p.lat && p.lon < ((b.lon - a.lon) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lon;
  });
  return crossed.length % 2 === 1;
}
