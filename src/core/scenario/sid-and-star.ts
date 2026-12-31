import { placeIn } from '../lists.ts';
import type { Procedure } from '../sector/procedures.ts';
import { namesIn } from './flight-plan.ts';
import { landsOn, runwayIn, type RoutePoint } from './scenario.ts';

/** Which SID and STAR a route flies. The simulator only knows the points. */

/** The SID that a route begins with. If it is the same for several runways, the first of `runways` counts. */
export function sidOf(route: readonly RoutePoint[], sids: readonly Procedure[], runways: readonly string[] = []): Procedure | undefined {
  return sids
    .filter((sid) => sid.kind === 'SID' && sid.points.length <= route.length && sid.points.every((name, i) => route[i].name === name))
    .sort((a, b) => b.points.length - a.points.length || placeIn(runways, a.runway) - placeIn(runways, b.runway))[0];
}

/** How well a STAR fits to an arrival. */
interface Match {
  star: Procedure;
  /** How many points of the route are its own, in their order. */
  shared: number;
  isNamed: boolean;
  isLedTo: boolean;
  isForRunway: boolean;
}

/**
 * The STAR of an arrival: the one its flight plan names, or the one that has most of the route's points. One
 * common point is only enough if the flight plan leads to the STAR.
 */
export function starOf(route: readonly RoutePoint[], plan: string, stars: readonly Procedure[]): Procedure | undefined {
  const [best] = matchesOf(route, namesIn(plan), stars);
  if (!best || best.shared === 0) return undefined;
  const flown = route.filter((p) => runwayIn(p.name) === null).length;
  const isMostOfIt = best.shared * 2 >= flown && (best.shared > 1 || best.isLedTo);
  return best.isNamed || isMostOfIt ? best.star : undefined;
}

/** The best one first. */
function matchesOf(route: readonly RoutePoint[], planned: readonly string[], stars: readonly Procedure[]): Match[] {
  const runway = landsOn(route);
  return stars
    .filter((star) => star.kind === 'STAR')
    .map((star) => ({ star, shared: sharedPoints(route, star), isNamed: planned.includes(star.name), isLedTo: planned.includes(star.points[0]), isForRunway: star.runway === runway }))
    .sort((a, b) => Number(b.isNamed) - Number(a.isNamed) || b.shared - a.shared || Number(b.isForRunway) - Number(a.isForRunway) || Number(b.isLedTo) - Number(a.isLedTo));
}

function sharedPoints(route: readonly RoutePoint[], { points }: Procedure): number {
  let [shared, from] = [0, 0];
  for (const { name } of route) {
    const at = points.indexOf(name, from);
    if (at >= 0) [shared, from] = [shared + 1, at + 1];
  }
  return shared;
}

/** What a route flies between its STAR and the landing, the landing included. */
export function tailOf(route: readonly RoutePoint[], star: Procedure | undefined): RoutePoint[] {
  const start = star ? route.findLastIndex((p) => star.points.includes(p.name)) + 1 : route.findIndex((p) => runwayIn(p.name) !== null);
  return start < 0 ? [] : route.slice(start);
}
