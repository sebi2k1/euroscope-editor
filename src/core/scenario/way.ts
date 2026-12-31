import { bearing, distance, towards, type LatLon } from '../geo/coords.ts';
import { nearestOnLine } from '../geo/path.ts';
import { MILE } from '../geo/units.ts';
import type { Places } from '../sector/places.ts';
import type { Role } from './role.ts';
import { placeOf, runwayIn, type Plane, type RoutePoint, type Scenario } from './scenario.ts';

/** Where a route leads on the map. */

/** The points of a route whose place is known. */
export interface Way {
  pts: LatLon[];
  /** The number that each of them has in the route. */
  of: number[];
}

/** A point of a route with its place. */
export type PathPoint = RoutePoint & { at: LatLon };

/** A point that is closer than this has been reached. */
export const REACHED_METRES = 150;
/** A route that is nothing but a landing begins this far out. */
const FINAL_METRES = 25 * MILE;

/** The way of arrivals. It also shows where those `flights` come from that start before its first point. */
export function wayIn(route: readonly RoutePoint[], s: Scenario, places: Places, airport: LatLon, flights: readonly LatLon[] = []): Way {
  // Of two points with the same name, the one nearer to the airport is meant. So this goes from the end.
  const way = reversed(placesOf(route.map((r, i) => ({ ...r, i })).toReversed(), s, places, airport));
  const start = farthestBefore(way, flights) ?? startOfFinal(way, route, s);
  return start ? { pts: [{ lat: start.lat, lon: start.lon }, ...way.pts], of: [way.of[0], ...way.of] } : way;
}

/** The way of all others. Of several points with one name, the nearest one is meant, and it goes on from there. */
const wayOut = (route: readonly RoutePoint[], s: Scenario, places: Places, from: LatLon): Way => placesOf(route.map((r, i) => ({ ...r, i })), s, places, from);

function placesOf(route: readonly (RoutePoint & { i: number })[], s: Scenario, places: Places, near: LatLon): Way {
  const way: Way = { pts: [], of: [] };
  for (const { name, i } of route) {
    const at = placeOf(name, s, places, way.pts.at(-1) ?? near);
    if (!at) continue;
    way.pts.push(at);
    way.of.push(i);
  }
  return way;
}

const reversed = ({ pts, of }: Way): Way => ({ pts: pts.toReversed(), of: of.toReversed() });

function farthestBefore({ pts }: Way, flights: readonly LatLon[]): LatLon | undefined {
  const [first] = pts;
  const outside = first ? flights.filter((f) => distance(f, first) > REACHED_METRES && (nearestOnLine(f, pts)?.from ?? 0) === 0) : [];
  return outside.sort((a, b) => distance(b, first) - distance(a, first))[0];
}

function startOfFinal({ pts, of }: Way, route: readonly RoutePoint[], s: Scenario): LatLon | undefined {
  const ils = pts.length === 1 ? s.ils.find((i) => i.runway === runwayIn(route[of[0]].name)) : undefined;
  return ils?.far ? towards(ils, bearing(ils.far, ils), FINAL_METRES) : undefined;
}

/** The points ahead of an aircraft, as far as their places are known. */
export function pointsAhead(p: Plane, role: Role, route: readonly RoutePoint[], s: Scenario, places: Places, airport: LatLon): PathPoint[] {
  const { pts, of } = role === 'arrival' ? wayIn(route, s, places, airport, [p]) : wayOut(route, s, places, p);
  const isStart = (at: LatLon, i: number) => i === 0 && distance(at, p) <= 1;
  return pts.map((at, i) => ({ ...route[of[i]], at })).filter(({ at }, i) => !isStart(at, i));
}
