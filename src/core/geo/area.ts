import { metresPerDegree, type LatLon } from './coords.ts';

/** A part of the world, in degrees. */
export interface Area {
  south: number;
  west: number;
  north: number;
  east: number;
}

export const isIn = ({ south, west, north, east }: Area, { lat, lon }: LatLon): boolean => lat >= south && lat <= north && lon >= west && lon <= east;

export const isOverlapping = (a: Area, b: Area): boolean => a.south <= b.north && a.north >= b.south && a.west <= b.east && a.east >= b.west;

/** Whether a place is inside of an outline. */
export function isInside(p: LatLon, outline: readonly LatLon[]): boolean {
  // How often a line from the place to the east crosses it.
  const crossed = outline.filter((a, i) => {
    const b = outline.at(i - 1)!;
    return a.lat > p.lat !== b.lat > p.lat && p.lon < ((b.lon - a.lon) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lon;
  });
  return crossed.length % 2 === 1;
}

/** The area around some places, with this many metres of room on each side. */
export function areaAround(places: Iterable<LatLon>, room = 0): Area {
  const area = { south: Infinity, west: Infinity, north: -Infinity, east: -Infinity };
  for (const { lat, lon } of places) {
    area.south = Math.min(area.south, lat);
    area.north = Math.max(area.north, lat);
    area.west = Math.min(area.west, lon);
    area.east = Math.max(area.east, lon);
  }
  const scale = metresPerDegree((area.south + area.north) / 2);
  const [lat, lon] = [room / scale.lat, room / scale.lon];
  return { south: area.south - lat, west: area.west - lon, north: area.north + lat, east: area.east + lon };
}
