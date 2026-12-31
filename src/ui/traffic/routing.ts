import type { Tx } from '../../core/files/history.ts';
import { nearestOnLine, pathLength, placeOnLine } from '../../core/geo/path.ts';
import * as edit from '../../core/scenario/edit.ts';
import type { PlaneValues } from '../../core/scenario/edit.ts';
import { expand } from '../../core/scenario/flight-plan.ts';
import type { Plane, RoutePoint } from '../../core/scenario/scenario.ts';
import type { Way } from '../../core/scenario/way.ts';
import { exitOf, type Procedure } from '../../core/sector/procedures.ts';
import type { ArrivalRoute } from '../../core/traffic/arrival-routes.ts';
import { requestOut } from '../../core/traffic/departures.ts';
import { descentFrom, enter, type Entry } from '../../core/traffic/descent.ts';
import { withAltitudes, withSid, planWithStar, type Routing } from '../../core/traffic/reroute.ts';
import { app } from '../app.ts';
import { directionsHere, elevation, isPoint, runwaysInUse } from './airport.ts';
import { departureRunways } from './departures.ts';
import { change, setPlanes } from './edits.ts';
import { flownBy, pathOf, roleOf, sidFor, wholeRoute } from './planes.ts';
import { wayOf } from './ways.ts';

/** Another way for a flight: its SID, its STAR or what its flight plan says. */

const routingOf = (p: Plane | undefined): Routing => ({ plan: p?.plan?.route ?? '', route: p ? flownBy(p) : [] });

export function withNewSid(p: Plane | undefined, sid: Procedure): Partial<PlaneValues> {
  const old = p && sidFor(p);
  const { plan, route } = withSid(routingOf(p), old, sid, isPoint, app.tables.airways);
  return { plan: { route: plan }, route, ...(p && { request: requestOut(p, route, old, sid) }) };
}

/** Only the flight plan. What it flies depends on where it starts. */
export const withNewStar = (p: Plane | undefined, star: Procedure): Partial<PlaneValues> => ({ plan: { route: planWithStar(p?.plan?.route ?? '', p && wholeRoute(p).star, star, isPoint) } });

export const setSid = (p: Plane, sid: Procedure): void => setPlanes([p], 'Change SID', withNewSid(p, sid));

/** A landing needs its runway in the setup. */
export function openRunway(tx: Tx, runway: string): void {
  const d = runwaysInUse().includes(runway) ? undefined : directionsHere().find((x) => x.runway === runway);
  if (d) edit.addIls(tx, app.scenarios.current!.doc, app.scenarios.traffic!, d);
}

/** Further away from its new way than this, an arrival is moved there. */
const KEEP_METRES = 9000;

export function setWay(p: Plane, way: ArrivalRoute): void {
  const line = wayOf(way);
  if (line.pts.length < 2) return app.say('The points of this route aren’t known here.', 'error');
  const stays = nearestOnLine(p, line.pts)!.away < KEEP_METRES;
  const entry = stays ? enter(p, line, false)! : entryAsFar(p, line);
  const route = way.route.slice(entry.first);
  const request = requestOn(route, p, way);
  const start = descentFrom(entry, way.route, line, elevation(), { altitude: p.altitude, request, route: p.route });
  const place = stays ? {} : { at: { lat: entry.lat, lon: entry.lon } };
  const plan = way.star && withNewStar(p, way.star);
  change(`Change ${way.star ? 'STAR' : 'route'} of ${p.callsign}`, (tx) => {
    openRunway(tx, way.runway);
    edit.setPlane(tx, app.scenarios.current!.doc, app.scenarios.traffic!, p, { ...place, heading: entry.heading, ...start, route, ...plan });
  });
}

/** On a way, with as far to go as an arrival has now. */
function entryAsFar(p: Plane, line: Way): Entry {
  const toGo = pathLength([p, ...pathOf(p).map((x) => x.at)]);
  return enter(placeOnLine(line.pts, pathLength(line.pts) - toGo)!.at, line, true)!;
}

/** The altitude it goes to by itself, at a point of its new route. The others that come this way have theirs there. */
function requestOn(route: readonly RoutePoint[], p: Plane, way: ArrivalRoute): Plane['request'] {
  const ahead = (q: Plane | undefined) => (route.some((r) => r.name === q?.request?.point) ? q!.request : undefined);
  return p.request && (ahead(p) ?? ahead(way.flights[0]) ?? p.request);
}

/** What the flight plan says as the route to fly: after the SID that leads there, and in the air from where it meets the plan. */
export function routeFromPlan(p: Plane): void {
  const planned = expand(p.plan?.route ?? '', isPoint, app.tables.airways);
  if (planned.length === 0) return app.say('No point of the flight plan is known here.', 'error');
  const isOut = roleOf(p) === 'departure';
  const sid = isOut ? sidInto(planned, p) : undefined;
  const route = withAltitudes(isOut ? afterSid(sid, planned) : fromWhereItMeets(planned, p), p.route ?? []);
  setPlanes([p], 'Renew route', { route, request: requestOut(p, route, sidFor(p), sid) });
}

/** The SID that leads to a planned point. The plan may begin with another point by now, which takes another SID. */
function sidInto(planned: readonly string[], p: Plane): Procedure | undefined {
  const own = sidFor(p);
  const runway = own?.runway ?? departureRunways()[0];
  return [...(own ? [own] : []), ...app.scenarios.procedures.sids.filter((sid) => sid.runway === runway)].find((sid) => planned.includes(exitOf(sid)));
}

const afterSid = (sid: Procedure | undefined, planned: readonly string[]): readonly string[] => (sid ? [...sid.points, ...planned.slice(planned.indexOf(exitOf(sid)) + 1)] : planned);

function fromWhereItMeets(planned: readonly string[], p: Plane): readonly string[] {
  const flown = flownBy(p).map((r) => r.name);
  const meets = flown.findIndex((name) => planned.includes(name));
  return meets < 0 ? planned : [...flown.slice(0, meets), ...planned.slice(planned.indexOf(flown[meets]))];
}
