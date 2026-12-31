import type { LineId } from '../files/linedoc.ts';
import type { LatLon } from '../geo/coords.ts';
import { parsePosition } from '../geo/notation.ts';
import type { Places } from '../sector/places.ts';
import type { BadLine } from '../sector/section.ts';
import type { Table } from './performance.ts';

/** A scenario for EuroScope's simulator: https://www.euroscope.hu/wp/scenario-file/ */

/** First words of the lines that an aircraft can have, in the order that EuroScope writes them. */
export const PLANE_LINES = ['@', '$FP', 'SIMDATA', '$ROUTE', 'START', 'DELAY', 'REQALT', 'INITIALPSEUDOPILOT', 'IASVARIATION', 'INSTRUCTION'] as const;
export type PlaneLine = (typeof PLANE_LINES)[number];

/** The flight plan, all values as written. */
export interface Plan {
  rules: string;
  type: string;
  speed: string;
  from: string;
  off: string;
  cruise: string;
  to: string;
  alternate: string;
  remarks: string;
  route: string;
}
/** Where the flight plan has them, counted in colons. */
export const PLAN_FIELDS: Record<keyof Plan, number> = {
  rules: 2,
  type: 3,
  speed: 4,
  from: 5,
  off: 6,
  cruise: 8,
  to: 9,
  alternate: 14,
  remarks: 15,
  route: 16,
};

export interface RoutePoint {
  /** The name of a point, a free position like `[55.77,9.26]`, or a runway to land on like `ILS26R`. */
  name: string;
  /** The altitude it is to be passed at, as written. */
  altitude: string;
}

/** An aircraft or a vehicle. */
export interface Plane extends LatLon {
  /** The `@` line. It also identifies the aircraft. */
  id: LineId;
  callsign: string;
  squawk: string;
  /** Feet. */
  altitude: number;
  /** Degrees. On the ground only: in the air EuroScope turns the aircraft to its first point. */
  heading: number;
  lines: Partial<Record<PlaneLine, LineId>>;
  plan: Plan | null;
  /** What the simulator flies. Null means it follows the flight plan. */
  route: RoutePoint[] | null;
  /** The minute it appears. */
  start: number;
  /** The least and the most seconds the pilot takes to answer. */
  delay: [string, string] | null;
  /** The altitude it goes to by itself, and the point where it has to be there. */
  request: { point: string; altitude: string } | null;
  /** The pseudo pilot who has it first. */
  pilot: string;
  /** Top speed on taxiways, in knots. */
  taxi: string;
  /** Knots by which its speed in the air may differ from the table, or null for EuroScope's usual ones. */
  variation: number | null;
  /** The pseudo pilot who sees it. ALL means everyone. */
  owner: string;
}

export interface Ils extends LatLon {
  line: LineId;
  runway: string;
  /** The other end of the runway, or a place in its direction if the line gives the course instead. */
  far: LatLon | null;
}

export interface Holding {
  line: LineId;
  point: string;
  course: string;
  /** 1 turns right, -1 left. */
  turn: string;
}

/** A route that pseudo pilots can give to any aircraft by its name. */
export interface NamedRoute {
  line: LineId;
  name: string;
  points: RoutePoint[];
}

export interface Controller {
  line: LineId;
  callsign: string;
  frequency: string;
  owner: string;
}

export interface Scenario {
  planes: Plane[];
  /** Elevation of the airport in feet. */
  altitude: { line: LineId; feet: number } | null;
  ils: Ils[];
  holdings: Holding[];
  routes: NamedRoute[];
  controllers: Controller[];
  metar: { line: LineId; text: string } | null;
  /** How fast its aircraft fly, where it says so itself. */
  performance: Table;
  bad: BadLine[];
}

/** EuroScope can simulate landings on this many runway ends at once. */
export const MAX_ILS = 4;

export function routePoints(text: string): RoutePoint[] {
  return text
    .split(/\s+/)
    .filter((w) => w !== '')
    .map((w) => {
      const at = w.lastIndexOf('/');
      return at < 0 ? { name: w, altitude: '' } : { name: w.slice(0, at), altitude: w.slice(at + 1) };
    });
}

export const routeText = (points: readonly RoutePoint[]): string => points.map((p) => (p.altitude === '' ? p.name : `${p.name}/${p.altitude}`)).join(' ');

/** `ILS26R` gives "26R". */
export const runwayIn = (name: string): string | null => /^ILS(\w+)$/i.exec(name)?.[1].toUpperCase() ?? null;

/** The runway a route ends on, if it does. */
export function landsOn(route: readonly RoutePoint[] | null): string | null {
  for (const p of route?.toReversed() ?? []) {
    const runway = runwayIn(p.name);
    if (runway !== null) return runway;
  }
  return null;
}

/** Where a point of a simulator route is. `near` is the one before it. */
export function placeOf(name: string, scenario: Scenario, places: Places, near?: LatLon): LatLon | undefined {
  const free = /^\[([^\]]+)\]$/.exec(name);
  if (free) return parsePosition(free[1]) ?? undefined;
  const runway = runwayIn(name);
  if (runway !== null) return scenario.ils.find((i) => i.runway === runway);
  return places(name, near);
}

const AIRPORT = /^[A-Z][A-Z0-9]{3}$/;

/** Codes of the airports that flight plans name. The first one is what the scenario is about. */
export function airportsIn(s: Scenario): string[] {
  const count = new Map<string, number>();
  for (const plane of s.planes) {
    if (!plane.plan) continue;
    // A flight between two airports names both, so the one where it stands or lands counts twice.
    const here = airportAt(plane, plane.plan, s);
    for (const code of new Set([plane.plan.from, plane.plan.to])) {
      if (AIRPORT.test(code)) count.set(code, (count.get(code) ?? 0) + (code === here ? 2 : 1));
    }
  }
  return [...count].sort((a, b) => b[1] - a[1]).map(([code]) => code);
}

function airportAt(plane: Plane, { from, to }: Plan, s: Scenario): string | undefined {
  const runway = landsOn(plane.route);
  if (runway !== null && s.ils.some((i) => i.runway === runway)) return to;
  return isOnGround(plane, s) ? from : undefined;
}

/** EuroScope shows the squawk 0000 as a vehicle. Some scenarios also give it to flights, but these go from one airport to another. */
export const isVehicle = (p: Plane): boolean => p.squawk === '0000' && !(p.plan?.from && p.plan.to);

/** The aircraft type alone, without wake category and equipment: H/B744/L is a B744. */
export const typeOf = (p: Plane): string => p.plan?.type.split('/').find((t) => t.length > 1) ?? p.plan?.type ?? '';

/** Aircraft that are lower than this above the airport stand on the ground. */
export const ON_GROUND_FEET = 200;
export const isOnGround = (p: Plane, s: Scenario): boolean => p.altitude < (s.altitude?.feet ?? 0) + ON_GROUND_FEET;
