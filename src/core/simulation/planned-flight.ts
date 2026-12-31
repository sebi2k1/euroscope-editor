import { distance, type LatLon } from '../geo/coords.ts';
import { pathLength } from '../geo/path.ts';
import { MILE } from '../geo/units.ts';
import type { Role } from '../scenario/role.ts';
import { landsOn, runwayIn, type Plane } from '../scenario/scenario.ts';
import type { PathPoint } from '../scenario/way.ts';
import type { Direction } from '../sector/runways.ts';
import type { Flight } from './fly.ts';

/** An aircraft with what is known about its way. */
export interface Mover {
  plane: Plane;
  role: Role;
  /** The points ahead. That of a landing is the threshold. */
  path: readonly PathPoint[];
  /** The runway that a departure takes. Those without one stay where they are. */
  runway?: string;
}

/** Finds the direction of a runway by its name. */
export type Runways = (runway: string) => Direction | undefined;

/** Points further from the end of an arrival than this may be others with the same name, unless it is far out itself. */
const FAR_METRES = 150_000;
/** They are if going there would take it further out of its way than this. */
const DETOUR_METRES = 200 * MILE;
/** Departures without any altitude climb at least this many feet above the airport. */
const LEAST_CLIMB = 1000;

/** What an aircraft does by itself, from the minute it appears. */
export function plannedFlight({ plane, path, role }: Mover, runways: Runways, elevation: number): Omit<Flight, 'rows'> {
  const inAir = (feet: number | undefined) => (feet !== undefined && feet > elevation ? feet : undefined);
  const request = inAir(Number(plane.request?.altitude));
  const ahead = role === 'arrival' ? pointsOfArrival(path, plane) : beforeLanding(path);
  const requestedAt = ahead.findIndex((p) => p.name === plane.request?.point);
  const way = ahead.map((p, i) => ({ at: p.at, altitude: (i === requestedAt ? request : undefined) ?? inAir(feetIn(p.altitude)) }));
  const runway = role === 'arrival' ? landsOn(plane.route) : null;
  const lands = runway === null ? undefined : runways(runway);
  // One that is too slow for the altitude of the last point goes on to it after that. A landing has its glide path.
  const level = lands ? undefined : way.findLast((p) => p.altitude !== undefined)?.altitude;
  return { start: plane.start * 60, at: plane, altitude: plane.altitude, way, lands, request: requestedAt < 0 ? request : undefined, level };
}

/** The same for a departure that begins to roll in this second. */
export function plannedDeparture(mover: Mover, runways: Runways, elevation: number, leaves: Direction, start: number): Omit<Flight, 'rows'> {
  const flight = plannedFlight(mover, runways, elevation);
  const level = flight.level ?? flight.request ?? Math.max(cruiseOf(mover.plane), elevation + LEAST_CLIMB);
  return { ...flight, start, at: leaves.from, altitude: elevation, leaves, level };
}

/** Feet, as a route or a flight plan has them: 5000, FL350, F350 or 350. */
function feetIn(text: string): number | undefined {
  const [, level, digits] = /^(F|FL)?(\d+)$/i.exec(text.trim()) ?? [];
  return digits === undefined ? undefined : Number(digits) * (level ? 100 : 1);
}

/** The level of the flight plan, for departures that say nothing else. */
function cruiseOf({ plan }: Plane): number {
  const feet = feetIn(plan?.cruise ?? '') ?? 0;
  return feet < 1000 ? feet * 100 : feet;
}

function beforeLanding(path: Mover['path']): Mover['path'] {
  const landing = path.findIndex((p) => runwayIn(p.name) !== null);
  return path.slice(0, landing < 0 ? undefined : landing);
}

/** The points without those that only have the same name. */
function pointsOfArrival(path: Mover['path'], from: LatLon): Mover['path'] {
  const points = beforeLanding(path);
  const end = (path[points.length] ?? path.at(-1))?.at;
  if (!end) return points;
  const reach = Math.max(FAR_METRES, 1.5 * distance(from, end));
  const isFar = (p: PathPoint | undefined) => p !== undefined && distance(p.at, end) > reach;
  const kept: PathPoint[] = [];
  for (let i = 0, next = 0; i < points.length; i = next) {
    // Several of them in a row are looked at together.
    for (next = i + 1; isFar(points[i]) && isFar(points[next]); next++);
    const some = points.slice(i, next);
    if (!isFar(points[i]) || detour(kept.at(-1)?.at ?? from, some, points[next]?.at ?? end) < DETOUR_METRES) kept.push(...some);
  }
  return kept;
}

const detour = (from: LatLon, via: readonly PathPoint[], to: LatLon): number => pathLength([from, ...via.map((p) => p.at), to]) - distance(from, to);
