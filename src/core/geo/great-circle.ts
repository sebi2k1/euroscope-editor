import type { LatLon } from './coords.ts';

/** Distances and directions between places so far apart that the earth isn't flat in between. */

const RADIANS = Math.PI / 180;
/** In nautical miles. */
const EARTH_RADIUS = 3440.065;

export function milesBetween(a: LatLon, b: LatLon): number {
  const height = Math.sin(((b.lat - a.lat) * RADIANS) / 2) ** 2;
  const width = Math.cos(a.lat * RADIANS) * Math.cos(b.lat * RADIANS) * Math.sin(((b.lon - a.lon) * RADIANS) / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(height + width)));
}

/** The direction in which the shortest way from a to b begins, 0 to 360. */
export function firstCourse(a: LatLon, b: LatLon): number {
  const turn = (b.lon - a.lon) * RADIANS;
  const east = Math.sin(turn) * Math.cos(b.lat * RADIANS);
  const north = Math.cos(a.lat * RADIANS) * Math.sin(b.lat * RADIANS) - Math.sin(a.lat * RADIANS) * Math.cos(b.lat * RADIANS) * Math.cos(turn);
  return (Math.atan2(east, north) / RADIANS + 360) % 360;
}

/** The place at this part of the shortest way from a to b, 0 to 1. */
export function onTheWay(a: LatLon, b: LatLon, part: number): LatLon {
  const angle = milesBetween(a, b) / EARTH_RADIUS;
  if (angle === 0) return { lat: a.lat, lon: a.lon };
  const [p, q] = [vector(a), vector(b)];
  const [x, y, z] = p.map((v, i) => (v * Math.sin((1 - part) * angle) + q[i] * Math.sin(part * angle)) / Math.sin(angle));
  return { lat: Math.asin(z) / RADIANS, lon: Math.atan2(y, x) / RADIANS };
}

const vector = ({ lat, lon }: LatLon): number[] => [Math.cos(lat * RADIANS) * Math.cos(lon * RADIANS), Math.cos(lat * RADIANS) * Math.sin(lon * RADIANS), Math.sin(lat * RADIANS)];
