import type { Plane, RoutePoint } from '../scenario/scenario.ts';
import { sidOf } from '../scenario/sid-and-star.ts';
import { exitOf, type Procedure } from '../sector/procedures.ts';

/** What a departure takes over when its SID is another one than that of the flight it is like. */

/** The one of these departures to take over all that isn't said: one with the same SID, else to the same point, else any. */
export function similarDeparture(departures: readonly Plane[], sid: Procedure | undefined, sids: readonly Procedure[]): Plane | undefined {
  const ranks = new Map(departures.map((p) => [p, likeness(p, sid, sids)]));
  const most = Math.max(...ranks.values());
  return departures.findLast((p) => ranks.get(p) === most);
}

function likeness(p: Plane, sid: Procedure | undefined, sids: readonly Procedure[]): number {
  const own = p.route && sid ? sidOf(p.route, sids, [sid.runway]) : undefined;
  if (!sid || !own) return p.plan?.rules === 'I' ? 1 : 0;
  if (own.name === sid.name) return 4;
  if (exitOf(own) === exitOf(sid)) return 3;
  return own.runway === sid.runway ? 2 : 1;
}

/** The requested altitude of a departure with another route. The end of its SID stands for the end of the new one. */
export function requestOut({ request, route: flown }: Plane, route: readonly RoutePoint[], old: Procedure | undefined, sid: Procedure | undefined): Plane['request'] {
  const isOn = (points: readonly RoutePoint[] | null) => points?.some((r) => r.name === request?.point) ?? false;
  if (!request || request.point === '' || isOn(route) || !isOn(flown)) return request;
  const isExit = old !== undefined && request.point === exitOf(old);
  return { point: isExit && sid ? exitOf(sid) : '', altitude: request.altitude };
}
