import { angleBetween, distance, type LatLon } from '../../core/geo/coords.ts';
import { nearestOnLine, type OnLine } from '../../core/geo/path.ts';
import { ON_GROUND_FEET, type Plane, type RoutePoint } from '../../core/scenario/scenario.ts';
import type { Way } from '../../core/scenario/way.ts';
import type { Taxi } from '../../core/sector/ese.ts';
import { descentFrom, enter, type Usual } from '../../core/traffic/descent.ts';
import * as parking from '../../core/traffic/parking.ts';
import { app } from '../app.ts';
import { direction, elevation, taxis } from './airport.ts';
import { kept } from './kept.ts';
import { usualGap } from './stands.ts';

/** Where an aircraft is put down. */
export interface Placement extends LatLon {
  heading: number;
  altitude: number;
  /** The stand, taxiway or runway it stands on, or the next point it flies to. */
  label: string;
  /** The line to the stand that it is at. */
  leadIn?: Taxi;
  /** For an arrival: the points ahead of it, the altitude it goes to by itself, and the metres to go. */
  route?: RoutePoint[];
  request?: Plane['request'];
  metres?: number;
}

/** Says so if traffic at this altitude would stand on the ground. */
export function inAir(altitude: number): boolean {
  const ok = altitude >= elevation() + ON_GROUND_FEET;
  if (!ok) app.say(`That is on the ground. The airport is at ${Math.round(elevation())} ft.`, 'error');
  return ok;
}

/** On its way in. It is as high as `like`, unless that is too high so close to the runway. */
export function onWay(at: LatLon, route: readonly RoutePoint[], way: Way, snap: boolean, like: Usual | undefined, own?: number): Placement | undefined {
  const entry = enter(at, way, snap, own);
  if (!entry) return undefined;
  const { lat, lon, heading, metres, first } = entry;
  return { lat, lon, heading, metres, label: route[first].name, route: route.slice(first), ...descentFrom(entry, route, way, elevation(), like) };
}

/** On the runway, as traffic that has just landed. */
export function onRunway(at: LatLon, runway: string): (Placement & { away: number }) | undefined {
  const d = direction(runway);
  const hit = d && nearestOnLine(at, [d.from, d.to]);
  return hit && { ...standingOn(hit, `Runway ${runway}`), away: hit.away, route: [{ name: `ILS${runway}`, altitude: '' }], metres: 0 };
}

const standingOn = ({ at, heading }: OnLine, label: string, isTurned = false): Placement => ({ ...at, heading: (heading + (isTurned ? 180 : 0)) % 360, altitude: elevation(), label });

/** A place on one of the lines, and the metres from there to the pointer. */
interface Spot {
  piece: Taxi;
  on: OnLine;
  away: number;
}

/** A stand draws the pointer from this many times as far away as a taxiway does. */
const STAND_REACH = 1.6;

/** At a stand, on a taxiway or anywhere else, facing the way it will go. */
export function onNetwork(at: LatLon, reach: number, near: (t: Taxi) => boolean, runway: string | undefined, heading: number | undefined, noseOut = false): Placement | undefined {
  const pieces = taxis().filter((t) => t.pts.length > 1 && near(t));
  const stand = nearest(standsAt(at, pieces), reach * STAND_REACH);
  if (stand) return { ...standingOn(stand.on, stand.piece.end, noseOut), leadIn: stand.piece };
  const line = nearest(linesAt(at, pieces), reach);
  return line && standingOn(line.on, line.piece.name, !(leadsTo(runway, line.piece) ?? isAhead(heading, line.on)));
}

const nearest = (spots: readonly Spot[], reach: number): Spot | undefined => spots.filter((s) => s.away < reach).sort((a, b) => a.away - b.away)[0];

/** The pointer can be at the end of a lead-in line or at the place where aircraft stand. */
const standsAt = (at: LatLon, pieces: readonly Taxi[]): Spot[] =>
  pieces.flatMap((piece) => {
    const on = piece.end === '' ? undefined : parking.parkAt(piece, usualGap());
    return on ? { piece, on, away: Math.min(distance(on.at, at), distance(piece.pts.at(-1)!, at)) } : [];
  });

const linesAt = (at: LatLon, pieces: readonly Taxi[]): Spot[] =>
  pieces.flatMap((piece) => {
    const on = nearestOnLine(at, piece.pts);
    return on ? { piece, on, away: on.away } : [];
  });

const isAhead = (heading: number | undefined, line: OnLine): boolean => heading === undefined || angleBetween(heading, line.heading) <= 90;

/** Whether the direction of a piece is the one to the runway. Undefined if none of its ends is nearer. */
function leadsTo(runway: string | undefined, piece: Taxi): boolean | undefined {
  const network = app.scenarios.homeAirport?.network;
  const threshold = runway === undefined ? undefined : direction(runway)?.from;
  return network && threshold && kept(`leads to ${runway} ${piece.id}`, () => parking.leadsTo(network, piece, threshold));
}
