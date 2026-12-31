import { bearing, distance, type LatLon } from '../geo/coords.ts';
import { nearestOnLine, pathLength } from '../geo/path.ts';
import { FOOT } from '../geo/units.ts';
import { ON_GROUND_FEET, runwayIn, type Plane, type RoutePoint } from '../scenario/scenario.ts';
import { REACHED_METRES, type Way } from '../scenario/way.ts';

/** Where an arrival begins its way, and how high it is there. */

export interface Entry extends LatLon {
  /** The number of the first route point that it flies to. */
  first: number;
  heading: number;
  /** Metres it has left to the end. */
  metres: number;
}

/**
 * An arrival that starts at `p`, or at the nearest place of its way if it is to start on it. What it had passed
 * before stands in front of the route point `own`.
 */
export function enter(p: LatLon, { pts, of }: Way, on: boolean, own = 0): Entry | undefined {
  const spot = nearestOnLine(p, pts);
  if (!spot) return undefined;
  const at = on ? spot.at : { lat: p.lat, lon: p.lon };
  // From outside, it first flies to where the way begins.
  const start = spot.from === 0 ? 0 : spot.next;
  const next = pts.findIndex((pt, i) => i >= start && (i === pts.length - 1 || distance(at, pt) >= REACHED_METRES));
  // Points whose place isn't known are still ahead, unless one that comes after them is behind, or they were before.
  const passed = of.slice(0, next).findLast((i) => i !== of[next]) ?? -1;
  return { ...at, first: Math.max(passed + 1, Math.min(own, of[next])), heading: bearing(at, pts[next]), metres: pathLength([at, ...pts.slice(next)]) };
}

type Request = Plane['request'];

/** What an arrival takes over from the flight it is like, or from itself when it is moved. */
export interface Usual {
  altitude: number;
  request: Request;
  route: readonly RoutePoint[] | null;
}

/** Without an altitude above this one, in feet. */
export function upTo<T extends { altitude?: number; route?: readonly RoutePoint[] | null; request?: Request }>(most: number, values: T): T {
  const lowered = <P extends { altitude: string }>(p: P): P => (Number(p.altitude) > most ? { ...p, altitude: String(most) } : p);
  return {
    ...values,
    ...(values.altitude !== undefined && { altitude: Math.min(values.altitude, most) }),
    ...(values.route && { route: values.route.map(lowered) }),
    ...(values.request && { request: lowered(values.request) }),
  };
}

/** The altitude of a 3° descent with this many metres to go, rounded down, but still in the air. */
export function descentAltitude(metres: number, elevation: number): number {
  const feet = elevation + (metres * Math.tan((3 * Math.PI) / 180)) / FOOT;
  const step = feet < 3000 ? 100 : 1000;
  return Math.max(Math.floor(feet / step) * step, Math.ceil((elevation + ON_GROUND_FEET) / 100) * 100);
}

/**
 * How high an arrival is where it enters its way, and the altitude it goes to by itself from there. It is as high
 * as usual, but not above a 3° descent. If the usual point for the altitude lies behind it, the last one before the
 * runway takes over. Without a flight to go by, that is also where a 3° descent is asked for.
 */
export function descentFrom(entry: Entry, route: readonly RoutePoint[], way: Way, elevation: number, usual: Usual | undefined): { altitude: number; request: Request } {
  const glide = descentAltitude(entry.metres, elevation);
  /** `least` is what it has to reach ahead, so it isn't lower than that yet. */
  const from = (least: number, request: Request) => ({ altitude: Math.min(usual?.altitude ?? Infinity, Math.max(glide, least)), request });
  const last = way.of.findLastIndex((i) => i >= entry.first && runwayIn(route[i].name) === null);
  const isOnFinal = last < 0;

  const old = usual?.request;
  if (old === null) return from(0, null);
  if (old && isAhead(old, route.slice(entry.first), isOnFinal)) return from(Number(old.altitude), old);
  // A point that never was on its route says nothing about where it is.
  if (old && old.point !== '' && !isOn(usual!.route, old.point)) return from(0, old);
  if (isOnFinal) return onFinal(from(0, null), old);
  const there = descentAltitude(pathLength(way.pts.slice(last)), elevation);
  return from(0, { point: route[way.of[last]].name, altitude: String(Math.min(there, Number(old?.altitude ?? there))) });
}

const isOn = (route: readonly RoutePoint[] | null, name: string): boolean => route?.some((r) => r.name === name) ?? false;

const isAhead = ({ point }: NonNullable<Request>, ahead: readonly RoutePoint[], isOnFinal: boolean): boolean => (point === '' ? !isOnFinal : isOn(ahead, point));

/** There it only goes down. */
const onFinal = (start: { altitude: number; request: Request }, old: Request | undefined): { altitude: number; request: Request } =>
  old && Number(old.altitude) < start.altitude ? { ...start, request: { point: '', altitude: old.altitude } } : start;
