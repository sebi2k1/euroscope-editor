import type { LatLon } from '../../core/geo/coords.ts';
import { expand } from '../../core/scenario/flight-plan.ts';
import * as roles from '../../core/scenario/role.ts';
import type { Role } from '../../core/scenario/role.ts';
import { isOnGround, landsOn, type Plane, type RoutePoint } from '../../core/scenario/scenario.ts';
import { sidOf } from '../../core/scenario/sid-and-star.ts';
import { pointsAhead } from '../../core/scenario/way.ts';
import type { Procedure } from '../../core/sector/procedures.ts';
import * as routes from '../../core/traffic/arrival-routes.ts';
import { app } from '../app.ts';
import { centre, isPoint, runwaysInUse, withRunways } from './airport.ts';
import { kept } from './kept.ts';

/** What the map and the forms want to know about the aircraft of the chosen scenario. */

export const roleOf = (p: Plane): Role => roles.roleOf(p, app.scenarios.traffic!, app.scenarios.home);
export const onGround = (p: Plane): boolean => isOnGround(p, app.scenarios.traffic!);
export const hasLanded = (p: Plane): boolean => roles.hasLanded(p, app.scenarios.traffic!);

/** What it flies: its own route, or the one of the flight plan if it has none. */
export const flownBy = (p: Plane): RoutePoint[] => p.route ?? expand(p.plan?.route ?? '', isPoint, app.tables.airways).map((name) => ({ name, altitude: '' }));
export const sidFor = (p: Plane): Procedure | undefined => kept(`sid ${p.id}`, () => sidOf(flownBy(p), app.scenarios.procedures.sids, runwaysInUse()));
/** The way of an arrival, also the part that lies behind it. */
export const wholeRoute = (p: Plane) => kept(`whole ${p.id}`, () => routes.wholeRoute(p, app.scenarios.procedures.stars));
/** Where a flight goes from its place on, with the names of the points. */
export const pathOf = (p: Plane) => kept(`path ${p.id}`, () => pointsAhead(p, roleOf(p), flownBy(p), withRunways(), app.tables.place, centre()));

/** The SID or STAR that a flight is on. */
export function procedureOf(p: Plane): Procedure | undefined {
  const role = roleOf(p);
  return role === 'departure' ? sidFor(p) : role === 'arrival' ? wholeRoute(p).star : undefined;
}

/** The SID, the STAR or the runway of a flight in one word, for lists and tags. */
export function wayName(p: Plane): string {
  const role = roleOf(p);
  if (role === 'departure') return sidFor(p)?.name ?? p.route?.[0]?.name ?? '';
  if (role === 'arrival') return wholeRoute(p).star?.name ?? landsOn(p.route) ?? '';
  return '';
}

/** Arrivals that are in the air. */
export const inbound = (): Plane[] => app.scenarios.traffic!.planes.filter((p) => roleOf(p) === 'arrival' && !onGround(p));

export const callsigns = (): string[] => app.scenarios.traffic!.planes.map((p) => p.callsign);

/** Everyone who is a pseudo pilot in this scenario. */
export const pseudoPilots = (): string[] =>
  kept('pilots', () => {
    const { planes, controllers } = app.scenarios.traffic!;
    const names = [...planes.flatMap((p) => [p.pilot, p.owner]), ...controllers.map((c) => c.owner)];
    return [...new Set(names)].filter((name) => name !== '' && name !== 'ALL').sort();
  });

/** An aircraft and the way it takes, to light up on the map. */
export const lightsOf = (p: Plane): (readonly LatLon[])[] => [[p], [p, ...pathOf(p).map((point) => point.at)]];
