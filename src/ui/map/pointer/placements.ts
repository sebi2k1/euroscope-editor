import { distance, turnBetween } from '../../../core/geo/coords.ts';
import type { Plane } from '../../../core/scenario/scenario.ts';
import { upTo } from '../../../core/traffic/descent.ts';
import { app } from '../../app.ts';
import { elevation } from '../../traffic/airport.ts';
import { draftRunway, draftWay, likeArrival, newArrival } from '../../traffic/drafts.ts';
import { onNetwork, onRunway, onWay, type Placement } from '../../traffic/placing.ts';
import { onGround, roleOf, sidFor, wholeRoute } from '../../traffic/planes.ts';
import { parkedAt } from '../../traffic/stands.ts';
import { ownWay, wayOf } from '../../traffic/ways.ts';
import { shapeOf } from '../shapes.ts';
import { overlaps } from '../view.ts';
import { spotAt } from './spot.ts';

/** Where the pointer puts an aircraft. `isFree` goes without snapping. */

const LINE_PX = 10;
const WAY_PX = 14;
/** The end of a lead-in line is some metres ahead of the aircraft. */
const LEAD_IN_DEGREES = 0.0012;
/** From further away, in metres per pixel, the runway is only a dot at the end of the way. */
const RUNWAY_UP_TO = 12;

/** Where a new departure would stand. */
export const departureAt = (x: number, y: number, isFree: boolean): Placement => onGroundAt(x, y, isFree, draftRunway());

function onGroundAt(x: number, y: number, isFree: boolean, runway: string | undefined, now?: Plane): Placement {
  const { at, metres, box } = spotAt(x, y, LINE_PX);
  const near = { x0: box.x0 - LEAD_IN_DEGREES, y0: box.y0 - LEAD_IN_DEGREES, x1: box.x1 + LEAD_IN_DEGREES, y1: box.y1 + LEAD_IN_DEGREES };
  const parked = now && parkedAt(now);
  const isNoseOut = parked !== undefined && Math.abs(turnBetween(parked.heading, now!.heading)) > 90;
  const found = isFree ? undefined : onNetwork(at, metres, (taxi) => overlaps(shapeOf(taxi).box, near), runway, now?.heading, isNoseOut);
  return found ?? { ...at, heading: now?.heading ?? 0, altitude: elevation(), label: '' };
}

/** Where a new arrival would start: on its way in, or on the runway if it has landed already. */
export function arrivalAt(x: number, y: number, isFree: boolean): Placement | null {
  const way = draftWay();
  if (!way) return null;
  const { at, metres } = spotAt(x, y, LINE_PX);
  const landed = app.view.metresPerPixel() < RUNWAY_UP_TO ? onRunway(at, way.runway) : undefined;
  if (landed && landed.away < metres) return landed;
  const like = likeArrival(false);
  // One that has landed says nothing about how high the others are.
  const usual = like && !onGround(like) ? like : undefined;
  const found = nearWay(x, y, isFree, (isSnapping) => onWay(at, way.route, wayOf(way), isSnapping, usual));
  const { altitude } = app.drafts.arrival;
  return found ? { ...upTo(newArrival()?.cruise ?? Infinity, found), ...(altitude !== null && { altitude }) } : null;
}

/** On the way if that is near, or else beside it. */
function nearWay(x: number, y: number, isFree: boolean, place: (isSnapping: boolean) => Placement | undefined): Placement | undefined {
  const { at, metres } = spotAt(x, y, WAY_PX);
  const snapped = isFree ? undefined : place(true);
  return snapped && distance(snapped, at) < metres ? snapped : place(false);
}

/** Where an aircraft goes that is being dragged. */
export function draggedTo(plane: Plane, x: number, y: number, isFree: boolean): Placement {
  if (onGround(plane)) return onGroundAt(x, y, isFree, sidFor(plane)?.runway, plane);
  const at = app.view.toLatLon(x, y);
  const { heading, altitude } = plane;
  return onItsWay(plane, x, y, isFree) ?? { ...at, heading, altitude, label: '' };
}

function onItsWay(plane: Plane, x: number, y: number, isFree: boolean): Placement | undefined {
  if (roleOf(plane) !== 'arrival' || !plane.route) return undefined;
  const at = app.view.toLatLon(x, y);
  const { route } = wholeRoute(plane);
  const own = route.length - plane.route.length;
  return nearWay(x, y, isFree, (isSnapping) => onWay(at, route, ownWay(plane), isSnapping, plane, own));
}
