import { EditError, type Tx } from '../../files/history.ts';
import type { LineDoc } from '../../files/linedoc.ts';
import { isOnEarth, type LatLon } from '../../geo/coords.ts';
import { formatCoord } from '../../geo/notation.ts';
import { headingCode } from '../heading-code.ts';
import { PLAN_FIELDS, routeText, type Plan, type Plane, type RoutePoint, type Scenario } from '../scenario.ts';
import { PlaneLines } from './plane-lines.ts';
import { plain, whole, word, type FieldValues } from './values.ts';

export interface PlaneValues {
  callsign: string;
  squawk: string;
  at: LatLon;
  altitude: number;
  heading: number;
  plan: Partial<Plan>;
  /** A flight plan instead of the one that is there. What it leaves out is as in a new one of EuroScope. */
  newPlan: Partial<Plan>;
  /** Null follows the flight plan. */
  route: readonly RoutePoint[] | null;
  start: number;
  delay: readonly [string, string] | null;
  request: { point: string; altitude: string } | null;
  pilot: string;
  taxi: string;
  /** Knots, or nothing for EuroScope's usual ones. */
  variation: string;
}

/** EuroScope takes up to this many knots. */
export const MOST_VARIATION = 20;

export function setPlane(tx: Tx, doc: LineDoc, s: Scenario, plane: Plane, change: Partial<PlaneValues>): void {
  const callsign = change.callsign === undefined ? plane.callsign : checkCallsign(change.callsign, s, plane);
  const lines = new PlaneLines(tx, doc, { ...plane, callsign });
  if (callsign !== plane.callsign) nameLines(lines);
  setState(lines, change);
  if (change.newPlan) writePlan(lines, change.newPlan);
  if (change.plan) setPlan(lines, change.plan);
  if (change.route !== undefined) setRoute(lines, change.route);
  if (change.start !== undefined) setStart(lines, change.start);
  if (change.delay) setDelay(lines, change.delay);
  if (change.request !== undefined) setRequest(lines, change.request);
  if (change.pilot !== undefined) setPilot(lines, change.pilot);
  if (change.taxi !== undefined) setTaxi(lines, change.taxi);
  if (change.variation !== undefined) setVariation(lines, change.variation);
}

export function checkCallsign(callsign: string, s: Scenario, own?: Plane): string {
  const v = word(callsign, 'A callsign');
  if (!/^[A-Z0-9_-]+$/.test(v)) throw new EditError('A callsign has only letters and digits.');
  if (s.planes.some((p) => p.id !== own?.id && p.callsign === v)) throw new EditError(`${v} is already in this scenario.`);
  return v;
}

function nameLines(lines: PlaneLines): void {
  const { callsign } = lines;
  lines.change('@', [[1, callsign]]);
  lines.change('$FP', [[0, `$FP${callsign}`]]);
  lines.change('SIMDATA', [[1, callsign]]);
  if (lines.hasLongRoute) lines.change('$ROUTE', [[1, callsign]]);
}

function setState(lines: PlaneLines, { squawk, at, altitude, heading }: Partial<PlaneValues>): void {
  const f = lines.fields('@');
  const values: FieldValues[] = [];
  if (squawk !== undefined) values.push([[2, squawkText(squawk)]]);
  if (at) values.push(placeTexts(at, f[4], f[5]).map((text, i) => [4 + i, text]));
  if (altitude !== undefined) values.push([[6, altitudeText(altitude)]]);
  if (heading !== undefined) values.push([[8, headingText(heading, f[8])]]);
  lines.change('@', values.flat());
}

function squawkText(value: string): string {
  const squawk = value.trim();
  if (!/^[0-7]{4}$/.test(squawk)) throw new EditError('A squawk is four digits from 0 to 7.');
  return squawk;
}

function placeTexts(at: LatLon, latLike: string, lonLike: string): string[] {
  if (!isOnEarth(at)) throw new EditError('This position isn’t on earth.');
  return [formatCoord(at.lat, 'lat', latLike.trim()), formatCoord(at.lon, 'lon', lonLike.trim())];
}

function altitudeText(feet: number): string {
  if (!Number.isFinite(feet)) throw new EditError('The altitude is a number of feet.');
  return String(Math.round(feet));
}

function headingText(degrees: number, old: string | undefined): string {
  if (!Number.isFinite(degrees)) throw new EditError('The heading is a number of degrees.');
  return String(headingCode(degrees, Number(old) || 0));
}

const PLAN_TEXT: Record<keyof Plan, (value: string) => string> = {
  rules: (v) => word(v, 'The rule'),
  type: (v) => word(v, 'The type'),
  speed: (v) => whole(v || '0', 'The speed'),
  from: (v) => word(v, 'The departure'),
  off: (v) => word(v, 'The time'),
  cruise: (v) => whole(v || '0', 'The cruising altitude'),
  to: (v) => word(v, 'The destination'),
  alternate: (v) => word(v, 'The alternate'),
  remarks: (v) => plain(v, 'A remark'),
  route: (v) => plain(v, 'A route'),
};

function setPlan(lines: PlaneLines, plan: Partial<Plan>): void {
  if (!lines.has('$FP')) lines.write('$FP', emptyPlan(lines.callsign));
  const values = Object.entries(plan) as [keyof Plan, string][];
  lines.change('$FP', values.map(([key, value]) => [PLAN_FIELDS[key], PLAN_TEXT[key](value)]));
}

function writePlan(lines: PlaneLines, plan: Partial<Plan>): void {
  lines.write('$FP', emptyPlan(lines.callsign));
  setPlan(lines, plan);
}

const emptyPlan = (callsign: string): string => [`$FP${callsign}`, '*A', 'I', '', '420', '', '', '', '', '', '00', '00', '0', '0', '', '', ''].join(':');

function setRoute(lines: PlaneLines, route: PlaneValues['route']): void {
  const text = route && route.length > 0 ? plain(routeText(route), 'A route') : null;
  if (lines.hasLongRoute) lines.change('$ROUTE', [[2, text ?? 'FP']]);
  else if (text === null) lines.drop('$ROUTE');
  else lines.write('$ROUTE', `$ROUTE:${text}`);
}

function setStart(lines: PlaneLines, minute: number): void {
  const start = whole(minute, 'The start minute');
  if (lines.has('START')) lines.write('START', `START:${start}`);
  else if (lines.hasLongRoute) lines.changeLongRoute([[3, start]]);
  else if (start !== '0') lines.write('START', `START:${start}`);
}

function setDelay(lines: PlaneLines, delay: readonly [string, string]): void {
  const [least, most] = delay.map((v) => whole(v, 'A delay'));
  if (Number(least) > Number(most)) throw new EditError('The first delay is the shorter one.');
  if (lines.hasLongRoute && !lines.has('DELAY')) lines.changeLongRoute([[4, least], [5, most]]);
  else lines.write('DELAY', `DELAY:${least}:${most}`);
}

function setRequest(lines: PlaneLines, value: PlaneValues['request']): void {
  const request = value && { point: word(value.point, 'A point'), altitude: whole(value.altitude, 'The altitude') };
  if (lines.hasLongRoute && !lines.has('REQALT')) {
    const isThere = lines.fields('$ROUTE').length > 6;
    if (request || isThere) lines.changeLongRoute([[6, request?.point ?? ''], [7, request?.altitude ?? '']]);
  } else if (request) lines.write('REQALT', `REQALT:${request.point}:${request.altitude}`);
  else lines.drop('REQALT');
}

function setPilot(lines: PlaneLines, value: string): void {
  const pilot = word(value, 'A callsign');
  if (pilot === '') lines.drop('INITIALPSEUDOPILOT');
  else lines.write('INITIALPSEUDOPILOT', `INITIALPSEUDOPILOT:${pilot}`);
}

function setTaxi(lines: PlaneLines, value: string): void {
  const taxi = whole(value, 'The taxi speed');
  if (lines.has('SIMDATA')) lines.change('SIMDATA', [[4, taxi]]);
  else lines.write('SIMDATA', `SIMDATA:${lines.callsign}:*:*:${taxi}:1:0.010`);
}

function setVariation(lines: PlaneLines, value: string): void {
  if (value.trim() === '') return lines.drop('IASVARIATION');
  const knots = Number(whole(value, 'The difference in speed'));
  if (knots > MOST_VARIATION) throw new EditError(`EuroScope takes 0 to ${MOST_VARIATION} knots.`);
  lines.write('IASVARIATION', `IASVARIATION:${knots}`);
}
