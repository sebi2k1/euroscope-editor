/** Places on earth and the little geometry that an airport needs. It takes the earth as flat, which is right to the millimetre there. */

/** In degrees. */
export interface LatLon {
  lat: number;
  lon: number;
}

/** Finds a place by its name. */
export type Lookup = (name: string) => LatLon | undefined;

const RADIANS = Math.PI / 180;

export const isOnEarth = ({ lat, lon }: LatLon): boolean => Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

/** Thousandths of an arc second, the finest step that the usual notation has (about 3 cm). */
const PER_DEGREE = 3_600_000;

/** The place that this one becomes once it is written into a file. */
export const snap = ({ lat, lon }: LatLon): LatLon => ({ lat: Math.round(lat * PER_DEGREE) / PER_DEGREE, lon: Math.round(lon * PER_DEGREE) / PER_DEGREE });

/** Equal for places that agree to a thousandth of an arc second. */
export const placeKey = ({ lat, lon }: LatLon): string => `${Math.round(lat * PER_DEGREE)},${Math.round(lon * PER_DEGREE)}`;

export const isSamePlace = (a: LatLon, b: LatLon): boolean => placeKey(a) === placeKey(b);

/** On the WGS84 ellipsoid, at a latitude. */
export function metresPerDegree(lat: number): LatLon {
  const f = lat * RADIANS;
  return {
    lat: 111132.954 - 559.822 * Math.cos(2 * f) + 1.175 * Math.cos(4 * f),
    lon: 111412.84 * Math.cos(f) - 93.5 * Math.cos(3 * f) + 0.118 * Math.cos(5 * f),
  };
}

/** Metres east and north of `a`, as seen halfway to `b`. */
function apart(a: LatLon, b: LatLon): [east: number, north: number] {
  const metres = metresPerDegree((a.lat + b.lat) / 2);
  return [(b.lon - a.lon) * metres.lon, (b.lat - a.lat) * metres.lat];
}

/** In metres. */
export const distance = (a: LatLon, b: LatLon): number => Math.hypot(...apart(a, b));

/** The direction from a to b, clockwise from true north, 0 to 360. */
export function bearing(a: LatLon, b: LatLon): number {
  const [east, north] = apart(a, b);
  return (Math.atan2(east, north) / RADIANS + 360) % 360;
}

/** The shorter way round from one direction to another, -180 to 180. To the right it is positive. */
export const turnBetween = (from: number, to: number): number => ((((to - from) % 360) + 540) % 360) - 180;

/** The angle between two directions, 0 to 180. */
export const angleBetween = (a: number, b: number): number => Math.abs(turnBetween(a, b));

/** The place this many metres from `p` in a direction. */
export function towards(p: LatLon, degrees: number, metres: number): LatLon {
  const scale = metresPerDegree(p.lat);
  const angle = degrees * RADIANS;
  return { lat: p.lat + (metres * Math.cos(angle)) / scale.lat, lon: p.lon + (metres * Math.sin(angle)) / scale.lon };
}

/** The place at this part of the way from a to b, 0 to 1. */
export const between = (a: LatLon, b: LatLon, part: number): LatLon => ({ lat: a.lat + (b.lat - a.lat) * part, lon: a.lon + (b.lon - a.lon) * part });

export const middleOf = (pts: readonly LatLon[]): LatLon => ({
  lat: pts.reduce((sum, p) => sum + p.lat, 0) / pts.length,
  lon: pts.reduce((sum, p) => sum + p.lon, 0) / pts.length,
});

/** The place on a straight line from a to b that is nearest to p, which part of the way it is at, and how far away. */
export function nearestOnSegment(p: LatLon, a: LatLon, b: LatLon): { at: LatLon; part: number; metres: number } {
  const scale = metresPerDegree(p.lat);
  const [ax, ay] = [(a.lon - p.lon) * scale.lon, (a.lat - p.lat) * scale.lat];
  const [dx, dy] = [(b.lon - a.lon) * scale.lon, (b.lat - a.lat) * scale.lat];
  const { part, metres } = nearestToOrigin(ax, ay, dx, dy);
  return { at: between(a, b, part), part, metres };
}

/** The same in metres on a plane, for a line that begins at `a` and is `d` long, seen from the origin. */
export function nearestToOrigin(ax: number, ay: number, dx: number, dy: number): { part: number; metres: number } {
  const square = dx * dx + dy * dy;
  const part = square === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / square));
  return { part, metres: Math.hypot(ax + dx * part, ay + dy * part) };
}
