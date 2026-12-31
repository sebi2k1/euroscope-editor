import { placeKey, type LatLon } from '../geo/coords.ts';
import { pathLength } from '../geo/path.ts';
import { KNOT } from '../geo/units.ts';
import type { Piece, Taxi } from './ese.ts';
import { pieceTitle, taxiwayOf } from './names.ts';
import { endOf, lastOf, type Network } from './network.ts';

export interface RouteLeg {
  piece: Taxi;
  /** True if the piece is driven from its last coordinate to its first. */
  reversed: boolean;
  metres: number;
}

export interface Route {
  legs: RouteLeg[];
  metres: number;
  pts: LatLon[];
}

/** The way to a junction from the one before it. */
interface Step {
  metres: number;
  leg?: RouteLeg;
  from?: string;
}

/** Shortest way between two junctions, or null if they aren't connected for this vehicle. */
export function findRoute(net: Network, from: string, to: string, vehicle: number): Route | null {
  if (!net.junctions.has(from) || !net.junctions.has(to)) return null;
  const steps = shortestSteps(net, from, to, vehicle);
  const last = steps.get(to);
  if (!last) return null;
  const legs: RouteLeg[] = [];
  for (let step = last; step.leg; step = steps.get(step.from!)!) legs.unshift(step.leg);
  return { legs, metres: last.metres, pts: legs.flatMap(({ piece, reversed }) => (reversed ? piece.pts.toReversed() : piece.pts)) };
}

function shortestSteps(net: Network, from: string, to: string, vehicle: number): Map<string, Step> {
  const steps = new Map<string, Step>([[from, { metres: 0 }]]);
  const open = new Set([from]);
  while (open.size > 0) {
    const key = nearestOpen(open, steps);
    if (key === to) break;
    open.delete(key);
    const { metres } = steps.get(key)!;
    for (const { piece, side } of net.junctions.get(key)!.ends) {
      if (!canUse(piece, vehicle)) continue;
      const leg = { piece, reversed: side === 1, metres: pathLength(piece.pts) };
      const next = placeKey(endOf(piece, side === 0 ? 1 : 0));
      if (metres + leg.metres >= (steps.get(next)?.metres ?? Infinity)) continue;
      steps.set(next, { metres: metres + leg.metres, leg, from: key });
      open.add(next);
    }
  }
  return steps;
}

const nearestOpen = (open: ReadonlySet<string>, steps: ReadonlyMap<string, Step>): string =>
  [...open].reduce((a, b) => (steps.get(b)!.metres < steps.get(a)!.metres ? b : a));

/** A vehicle can use a piece if its own value AND the usage flag is not 0. */
const canUse = (piece: Taxi, vehicle: number): boolean => piece.flag === null || (piece.flag & vehicle) !== 0;

/** Where a route can start or end, with the line that leads there. */
export interface RoutePlace {
  key: string;
  pts: readonly LatLon[];
}

/** Stands, holding points and the ends of runway exits, by their names. */
export function routePlaces({ taxis, exits, junctions }: Network): Map<string, RoutePlace> {
  const places = new Map<string, RoutePlace>();
  const add = (name: string, piece: Piece) => {
    if (piece.pts.length < 2) return;
    const place = { key: placeKey(lastOf(piece)), pts: piece.pts };
    if (!junctions.has(place.key)) return;
    const known = places.get(name);
    if (known?.key !== place.key) places.set(known ? `${name} (${piece.name})` : name, place);
  };
  for (const taxi of taxis) if (taxi.end !== '') add(taxi.end, taxi);
  for (const exit of exits) add(`Exit ${pieceTitle(exit)}`, exit);
  return places;
}

/** The legs of a route, where those along the same taxiway are one, up to a stand or holding point. */
export function stretchesOf(legs: readonly RouteLeg[]): RouteLeg[][] {
  const stretches: RouteLeg[][] = [];
  for (const leg of legs) {
    const last = stretches.at(-1);
    if (last && isOneStretch(last.at(-1)!.piece, leg.piece)) last.push(leg);
    else stretches.push([leg]);
  }
  return stretches;
}

const isOneStretch = (a: Taxi, b: Taxi): boolean => a.end === '' && b.end === '' && a.speed === b.speed && taxiwayOf(a.name) === taxiwayOf(b.name);

/** Knots, on a piece whose speed can't be used. */
const USUAL_SPEED = 15;

/** Seconds at the maximum speeds. */
export const drivingTime = (legs: readonly RouteLeg[]): number => legs.reduce((sum, { piece, metres }) => sum + metres / ((Number(piece.speed) || USUAL_SPEED) * KNOT), 0);

/** Why there is no route: one of the places isn't there, nothing connects them, or a usage flag is in the way. */
export function obstacleBetween({ junctions, island }: Network, from: string, to: string): 'gone' | 'apart' | 'locked' {
  const islands = [from, to].map((key) => junctions.get(key)?.ends.map(({ piece }) => island.get(piece))[0]);
  if (islands.includes(undefined)) return 'gone';
  return islands[0] === islands[1] ? 'locked' : 'apart';
}
