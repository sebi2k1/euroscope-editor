import { bare, expand, wordsOf } from '../scenario/flight-plan.ts';
import type { RoutePoint } from '../scenario/scenario.ts';
import type { Airways } from '../sector/places.ts';
import { exitOf, type Procedure } from '../sector/procedures.ts';

/** Gives a flight another SID or STAR, in its flight plan and in what it flies. */

export interface Routing {
  /** The route of the flight plan. */
  plan: string;
  /** What the simulator flies. */
  route: RoutePoint[];
}

type IsPoint = (name: string) => boolean;

/** Points by name, with the altitudes that the route had for them. */
export const withAltitudes = (names: readonly string[], old: readonly RoutePoint[]): RoutePoint[] => names.map((name) => old.find((p) => p.name === name) ?? { name, altitude: '' });

/** The flight with another SID. What it flies after the SID stays, as far as the flight plan does. */
export function withSid(routing: Routing, old: Procedure | undefined, sid: Procedure, isPoint: IsPoint, airways: Airways): Routing {
  const words = wordsOf(routing.plan);
  const plan = joined(replaced(words, old && { name: old.name, point: exitOf(old) }, { name: sid.name, point: exitOf(sid) }, isPoint));
  const isSameExit = old !== undefined && exitOf(old) === exitOf(sid);
  const rest = isSameExit ? routing.route.slice(old.points.length) : afterExit(sid, plan, routing.route, isPoint, airways);
  return { plan, route: [...withAltitudes(sid.points, routing.route), ...rest] };
}

/** The simulator route can have points that the flight plan doesn't show. They stay if it leads there. */
function afterExit(sid: Procedure, plan: string, route: readonly RoutePoint[], isPoint: IsPoint, airways: Airways): RoutePoint[] {
  const planned = expand(plan, isPoint, airways);
  const after = planned.slice(planned.indexOf(exitOf(sid)) + 1);
  const joins = route.findIndex((p) => p.name === after[0]);
  return joins < 0 ? withAltitudes(after, []) : route.slice(joins);
}

/** The flight plan of an arrival with another STAR. */
export function planWithStar(plan: string, old: Procedure | undefined, star: Procedure, isPoint: IsPoint): string {
  // Seen from the airport, both ends of a flight plan look the same.
  const fromEnd = replaced(wordsOf(plan).toReversed(), old && { name: old.name, point: old.points[0] }, { name: star.name, point: star.points[0] }, isPoint);
  return joined(fromEnd.toReversed());
}

const joined = (words: readonly string[]): string => words.join(' ');

/** A SID or STAR and the point where the flight leaves or joins it. */
interface Link {
  name: string;
  point: string;
}

/**
 * The words of a flight plan, from the airport on, with another first point. The airway from the old one doesn't lead
 * there, so a direct leg takes its place. A SID or STAR that the plan names is renamed.
 */
function replaced(words: readonly string[], from: Link | undefined, to: Link, isPoint: IsPoint): string[] {
  if (words.length === 0) return [to.point];
  const named = from ? words.findIndex((word) => bare(word) === from.name) : -1;
  const renamed = named < 0 ? [...words] : words.with(named, words[named].replace(from!.name, to.name));
  const at = renamed.findIndex((word) => (from ? bare(word) === from.point : isPoint(bare(word))));
  if (at < 0 || bare(renamed[at]) === to.point) return renamed;
  return renamed.map((word, i) => {
    if (i === at) return to.point;
    return i === at + 1 && !isPoint(bare(word)) ? 'DCT' : word;
  });
}
