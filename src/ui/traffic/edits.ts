import type { Tx } from '../../core/files/history.ts';
import { angleBetween } from '../../core/geo/coords.ts';
import * as edit from '../../core/scenario/edit.ts';
import type { PlaneValues } from '../../core/scenario/edit.ts';
import type { Phase } from '../../core/scenario/performance.ts';
import { landsOn, routeText, type Plan, type Plane, type RoutePoint } from '../../core/scenario/scenario.ts';
import { speedIn } from '../../core/scenario/speed-text.ts';
import { parkAt } from '../../core/traffic/parking.ts';
import { app } from '../app.ts';
import { taxis } from './airport.ts';
import { nextArrival, nextCallsign } from './drafts.ts';
import type { Placement } from './placing.ts';
import { onGround, roleOf } from './planes.ts';
import { flownType, speedsOf } from './speeds.ts';
import { parkedAt, usualGap } from './stands.ts';

/** What buttons, keys and map gestures change in the chosen scenario. Each edit is a single undo step. */

const doc = () => app.scenarios.current!.doc;

/** Runs an edit, unless the ground layout that the scenario needs isn't open. */
export function change<T>(label: string, run: (tx: Tx) => T): T | undefined {
  if (app.scenarios.missingLayout === null) return app.edit(label, run);
  app.say(`That needs the ground layout of ${app.scenarios.missingLayout}.`, 'error');
  return undefined;
}

export function setPlanes(planes: readonly Plane[], what: string, values: Partial<PlaneValues> | ((p: Plane) => Partial<PlaneValues>)): void {
  // A form can still have an aircraft as it was before the last edit.
  const all = planes.flatMap(({ id }) => app.scenarios.plane(id) ?? []);
  if (all.length === 0) return;
  change(all.length > 1 ? `${what} of ${all.length} aircraft` : `${what} of ${all[0].callsign}`, (tx) => {
    for (const p of all) edit.setPlane(tx, doc(), app.scenarios.traffic!, p, typeof values === 'function' ? values(p) : values);
  });
}

const PLAN_WORDS: Record<keyof Plan, string> = {
  rules: 'flight rules',
  type: 'type',
  speed: 'speed',
  from: 'departure',
  off: 'time of departure',
  cruise: 'cruising altitude',
  to: 'destination',
  alternate: 'alternate',
  remarks: 'remarks',
  route: 'flight plan route',
};

export const setPlan = (p: Plane, key: keyof Plan, value: string): void => setPlanes([p], `Change ${PLAN_WORDS[key]}`, { plan: { [key]: value } });

/** Without an altitude, it doesn't go anywhere by itself. */
export function setRequest(p: Plane, { altitude = p.request?.altitude ?? '', point = p.request?.point ?? '' }: { altitude?: string; point?: string }): void {
  if (altitude.trim() === '' && point.trim() !== '' && !p.request) return app.say('Set the altitude first.', 'error');
  setPlanes([p], 'Change requested altitude', { request: altitude.trim() === '' ? null : { point, altitude } });
}

/** Takes one number of seconds, or the least and the most. */
export function setDelay(p: Plane, text: string): void {
  const [, least, most = least] = /^\s*(\d+)(?:\s*[-–: ]\s*(\d+))?\s*$/.exec(text) ?? [];
  if (least === undefined) app.say('Two numbers, like 1-2.', 'error');
  else setPlanes([p], 'Change delay', { delay: [least, most] });
}

export function setOwner(planes: readonly Plane[], owner: string): void {
  change('Change pseudo pilot', (tx) => {
    // What is written for one can change who the next one belongs to, so each is looked up anew.
    for (const { id } of planes) edit.setOwner(tx, doc(), app.scenarios.plane(id)!, owner);
  });
}

/** Starts them some minutes later, or earlier with a minus. */
export function shift(planes: readonly Plane[], text: string): void {
  const by = /^\s*([-+–]?)\s*(\d+)\s*$/.exec(text);
  if (!by) return app.say('Give the minutes, like 5 or -5.', 'error');
  const minutes = Number(by[2]) * (by[1] === '' || by[1] === '+' ? 1 : -1);
  if (planes.some((p) => p.start + minutes < 0)) return app.say('One of them would start before minute 0.', 'error');
  setPlanes(planes, 'Change start', (p) => ({ start: p.start + minutes }));
}

export function deletePlanes(planes: readonly Plane[]): void {
  change(planes.length > 1 ? `Delete ${planes.length} aircraft` : `Delete ${planes[0].callsign}`, (tx) => edit.deletePlanes(tx, doc(), planes));
}

/** Another one like it. An arrival comes after the others, a departure stands where the first one does. */
export function copyPlane(p: Plane): void {
  const start = roleOf(p) === 'arrival' && !onGround(p) ? nextArrival(landsOn(p.route) ?? undefined) : p.start;
  change(`Copy ${p.callsign}`, (tx) => {
    const id = edit.copyPlane(tx, doc(), app.scenarios.traffic!, p, nextCallsign(p));
    if (start !== p.start) edit.setPlane(tx, doc(), app.scenarios.traffic!, app.scenarios.plane(id)!, { start });
    app.selection = { kind: 'planes', ids: [id] };
  });
  app.focusName = true;
  app.changed();
}

export function movePlane(p: Plane, to: Placement): void {
  setPlanes([p], 'Move', { at: to, heading: to.heading, ...(onGround(p) ? {} : { altitude: to.altitude, ...onItsWay(p, to) }) });
}

/** Changes to the way in, without the ones that would only write a line anew. */
const onItsWay = (p: Plane, { route, request }: Placement): Partial<PlaneValues> => ({
  ...(route && !isSameRoute(route, p.route ?? []) ? { route } : {}),
  ...(request !== undefined && request !== p.request ? { request } : {}),
});

const isSameRoute = (a: readonly RoutePoint[], b: readonly RoutePoint[]): boolean => routeText(a) === routeText(b);

export const turnPlane = (p: Plane, heading: number): void => setPlanes([p], 'Turn', { heading });

/** Puts it on the lead-in line of a stand, as far from its end as it stands now or as the others do. */
export function parkPlane(p: Plane, name: string): void {
  const wanted = name.trim().toLowerCase();
  const own = parkedAt(p);
  const piece = taxis().find((t) => t.end.toLowerCase() === wanted && t.pts.length > 1);
  if (!piece) return app.say(`No stand or holding point is called “${name.trim()}”.`, 'error');
  const spot = parkAt(piece, own?.gap ?? usualGap())!;
  const isNoseOut = own !== undefined && angleBetween(own.heading, p.heading) > 90;
  setPlanes([p], 'Move', { at: spot.at, heading: (spot.heading + (isNoseOut ? 180 : 0)) % 360 });
}

/** Changes a speed of the type of an aircraft, for everyone of that type in the scenario. */
export function setSpeed(p: Plane, level: number, phase: Phase, text: string): void {
  const speed = speedIn(text);
  if (speed === undefined) return app.say('Knots like 250, or a Mach number like M.78.', 'error');
  const type = flownType(p);
  change(`Change speed of ${type}`, (tx) => edit.setSpeed(tx, doc(), app.scenarios.traffic!, type, speedsOf(p).rows, level, phase, speed));
}

export const dropSpeeds = (type: string): void => change(`Usual speeds for ${type}`, (tx) => edit.dropSpeeds(tx, doc(), type));
