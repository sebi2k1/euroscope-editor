import type { LatLon } from '../geo/coords.ts';
import { MILE } from '../geo/units.ts';
import { isKnown, NOWHERE, type Fields } from './fields.ts';

/**
 * Lines of plugin maps that work out places, such as COORD_PBD for a bearing and a distance from a point. The rules are
 * those of the developer guides of Ground Radar and TopSky. Distances are in nautical miles.
 */

const RAD = Math.PI / 180;
/** A turn of 3° a second, in radians an hour. */
const RATE = 60 * Math.PI;
/** What pulls an aircraft round at the greatest bank of 25°, in nautical miles and hours. */
const PULL = ((9.80665 * 3600 ** 2) / MILE) * Math.tan(25 * RAD);
const FINEST_SPACING = 0.1;

type Side = 1 | -1;
const SIDES: Record<string, Side | undefined> = { R: 1, L: -1 };

interface Line {
  fields: Fields;
  /** The place of the line before. */
  last: LatLon;
  /** How far magnetic north is east of true north, in degrees. */
  variation: number;
}

/** What a line stands for. A place that can't be worked out has no numbers. */
const KINDS: Record<string, (line: Line) => LatLon[]> = {
  FC: courseFromLast,
  PBD: bearingAndDistance,
  PBX: crossingOfBearings,
  CR: courseToBearing,
  FD: courseToDistance,
  AF: arcAround,
  CIRCLE: circleAround,
  TURN: turnFromLast,
  DF: turnToPoint,
  HM: holding,
};

export const isKind = (kind: string): boolean => Object.hasOwn(KINDS, kind);

/** The places that a line such as `COORD_PBD:RUDER:82:10` stands for, or null if they can't be worked out. */
export function workOut(kind: string, line: Line): LatLon[] | null {
  const places = KINDS[kind](line);
  return places.length > 0 && places.every(isKnown) ? places : null;
}

function courseFromLast({ fields, last, variation }: Line): LatLon[] {
  const course = bearing(fields, variation);
  return [ahead(last, course, fields.number())];
}

function bearingAndDistance({ fields, variation }: Line): LatLon[] {
  const from = fields.place();
  const course = bearing(fields, variation);
  return [ahead(from, course, fields.number())];
}

function crossingOfBearings({ fields, variation }: Line): LatLon[] {
  const a = fields.place();
  const courseA = bearing(fields, variation);
  const b = fields.place();
  return crossing(a, courseA, b, bearing(fields, variation));
}

function courseToBearing({ fields, last, variation }: Line): LatLon[] {
  const course = bearing(fields, variation);
  const to = fields.place();
  return crossing(last, course, to, bearing(fields, variation));
}

/** The nearer of the places ahead where the course meets a circle around the point. */
function courseToDistance({ fields, last, variation }: Line): LatLon[] {
  const course = bearing(fields, variation);
  const [x, y] = seenFrom(last, fields.place());
  const middle = x * Math.sin(course * RAD) + y * Math.cos(course * RAD);
  const half = Math.sqrt(fields.number() ** 2 - (x * x + y * y - middle * middle));
  return [ahead(last, course, middle > half ? middle - half : middle + half)];
}

function arcAround({ fields, variation }: Line): LatLon[] {
  const centre = fields.place();
  const [radius, spacing] = [fields.number(), fields.number()];
  const start = bearing(fields, variation);
  const side = fields.text() === '<' ? -1 : 1;
  const by = fullTurn(side * (bearing(fields, variation) - start));
  return arc(centre, radius, start, side * by, spacing);
}

function circleAround({ fields }: Line): LatLon[] {
  const centre = fields.place();
  return arc(centre, fields.number(), 0, 360, fields.number());
}

function turnFromLast({ fields, last, variation }: Line): LatLon[] {
  const [radius, spacing] = [turnRadius(fields), fields.number()];
  const course = bearing(fields, variation);
  const by = fields.number();
  return turn(last, course, by < 0 ? -1 : 1, radius, Math.min(Math.abs(by), 360), spacing);
}

/** Without a side, it is the shorter turn. */
function turnToPoint({ fields, last, variation }: Line): LatLon[] {
  const course = bearing(fields, variation);
  const side = SIDES[fields.name()];
  const [radius, spacing] = [turnRadius(fields), fields.number()];
  const to = fields.place();
  const sides: Side[] = side ? [side] : [1, -1];
  const [by, shortest] = sides.map((s) => [turnTowards(last, course, s, radius, to), s] as const).sort((a, b) => a[0] - b[0])[0];
  if (by === Infinity) return [to];
  return [...(by === 0 ? [last] : turn(last, course, shortest, radius, by, spacing)), to];
}

function holding({ fields, variation }: Line): LatLon[] {
  const fix = fields.place();
  const inbound = bearing(fields, variation);
  const side = SIDES[fields.name()];
  const leg = fields.text();
  const [radius, spacing] = [turnRadius(fields), fields.number()];
  if (!side) return [];
  const away = turn(fix, inbound, side, radius, 180, spacing);
  const abeam = ahead(away[away.length - 1], inbound + 180, legLength(leg, radius));
  return [...away, ...turn(abeam, inbound + 180, side, radius, 180, spacing), fix];
}

/** In minutes, the speed is the one that belongs to the turns. */
function legLength(leg: string, radius: number): number {
  const minutes = /^([\d.]+)MIN$/i.exec(leg)?.[1];
  return minutes ? (Number(minutes) / 60) * Math.min(radius * RATE, Math.sqrt(radius * PULL)) : Number(leg || NaN);
}

/** With an M behind it, a bearing is magnetic. */
function bearing(fields: Fields, variation: number): number {
  const [, degrees, magnetic] = /^([-+]?[\d.]+)(M?)$/i.exec(fields.text()) ?? [];
  return Number(degrees) + (magnetic ? variation : 0);
}

/** A distance, or the speed that a turn is flown with. */
function turnRadius(fields: Fields): number {
  const [, digits, knots] = /^([\d.]+)(KTS)?$/i.exec(fields.text()) ?? [];
  const value = Number(digits);
  return knots ? Math.max(value / RATE, value ** 2 / PULL) : value;
}

const fullTurn = (degrees: number): number => ((degrees % 360) + 360) % 360;

/** The place this many miles away along a great circle, for longer ways than `towards` is made for. */
function ahead(from: LatLon, course: number, miles: number): LatLon {
  const [lat, far, direction] = [from.lat * RAD, (miles / 60) * RAD, course * RAD];
  const up = Math.sin(lat) * Math.cos(far) + Math.cos(lat) * Math.sin(far) * Math.cos(direction);
  const right = Math.atan2(Math.sin(direction) * Math.sin(far) * Math.cos(lat), Math.cos(far) - Math.sin(lat) * up);
  return { lat: Math.asin(up) / RAD, lon: from.lon + right / RAD };
}

/** Miles east and north of a place, on a flat map. */
const seenFrom = (from: LatLon, p: LatLon): [number, number] => [(p.lon - from.lon) * 60 * Math.cos(from.lat * RAD), (p.lat - from.lat) * 60];

/** Where a course from one place meets a course from another, unless they are parallel. */
function crossing(a: LatLon, courseA: number, b: LatLon, courseB: number): LatLon[] {
  const [x, y] = seenFrom(a, b);
  const [ax, ay, bx, by] = [Math.sin(courseA * RAD), Math.cos(courseA * RAD), Math.sin(courseB * RAD), Math.cos(courseB * RAD)];
  const apart = ax * by - ay * bx;
  return Math.abs(apart) < 1e-6 ? [] : [ahead(a, courseA, (x * by - y * bx) / apart)];
}

/** Points of an arc, clockwise by a number of degrees or the other way round if there is a minus. */
function arc(centre: LatLon, radius: number, start: number, by: number, spacing: number): LatLon[] {
  const steps = Math.max(1, Math.ceil(Math.abs(by) / Math.max(FINEST_SPACING, spacing)));
  if (Number.isNaN(steps)) return [NOWHERE];
  return Array.from({ length: steps + 1 }, (_, i) => ahead(centre, start + (by * i) / steps, radius));
}

/** Points of a turn off a course. */
const turn = (from: LatLon, course: number, side: Side, radius: number, by: number, spacing: number): LatLon[] =>
  arc(ahead(from, course + side * 90, radius), radius, course - side * 90, side * by, spacing);

/** By how much to turn until a point is straight ahead, or `Infinity` if it is inside of the turn. */
function turnTowards(from: LatLon, course: number, side: Side, radius: number, to: LatLon): number {
  const [x, y] = seenFrom(ahead(from, course + side * 90, radius), to);
  const far = Math.hypot(x, y);
  if (far <= radius) return Infinity;
  const leave = Math.atan2(x, y) / RAD - (side * Math.acos(radius / far)) / RAD;
  const by = fullTurn(side * (leave - (course - side * 90)));
  // Straight ahead must not become a full circle.
  return by > 359 ? 0 : by;
}
