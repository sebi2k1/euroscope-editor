import { placeIn } from '../lists.ts';
import { roleOf } from '../scenario/role.ts';
import { isOnGround, landsOn, runwayIn, type Plane, type RoutePoint, type Scenario } from '../scenario/scenario.ts';
import { starOf, tailOf } from '../scenario/sid-and-star.ts';
import type { Procedure } from '../sector/procedures.ts';

/** A way to the runway: a STAR and what comes after it, or whatever else the arrivals of a scenario fly. */
export interface ArrivalRoute {
  star: Procedure | undefined;
  runway: string;
  route: RoutePoint[];
  /** The arrivals of the scenario that come this way. */
  flights: Plane[];
}

/** What is known about the airport of the scenario. */
interface Here {
  home: string | undefined;
  stars: readonly Procedure[];
  runways: readonly string[];
  isPoint: (name: string) => boolean;
}

const point = (name: string): RoutePoint => ({ name, altitude: '' });
const landing = (runway: string): RoutePoint => point(`ILS${runway}`);

/** The ways that arrivals here take, the most used first, then the other STARs, then the last miles to each of the runways. */
export function arrivalRoutes(s: Scenario, here: Here): ArrivalRoute[] {
  const used = usedRoutes(s, here);
  const inSetup = (runway: string) => placeIn(s.ils.map((i) => i.runway), runway);
  const byRunway = (a: ArrivalRoute, b: ArrivalRoute) => inSetup(a.runway) - inSetup(b.runway) || a.runway.localeCompare(b.runway);
  return [...used, ...otherStars(used, here).sort(byRunway), ...finals(used, here).sort(byRunway)];
}

/** The way of an arrival with what it has passed of its STAR when it starts. Shortcuts that it flies stay. */
export function wholeRoute(p: Plane, stars: readonly Procedure[]): { star: Procedure | undefined; route: RoutePoint[] } {
  const route = p.route ?? [];
  const star = starOf(route, p.plan?.route ?? '', stars);
  const passed = star ? star.points.slice(0, Math.max(0, star.points.indexOf(route[0].name))) : [];
  return { star, route: [...passed.map(point), ...route] };
}

function usedRoutes(s: Scenario, { home, stars }: Here): ArrivalRoute[] {
  const arrivals = s.planes.filter((p) => landsOn(p.route) !== null && roleOf(p, s, home) === 'arrival' && !isOnGround(p, s));
  const flown = arrivals.map((p) => ({ ...wholeRoute(p, stars), p }));
  const same = Map.groupBy(flown, ({ route }) => route.map((r) => r.name).join(' '));
  return [...same.values()].map((all) => ({ star: all[0].star, runway: landsOn(all[0].route)!, route: all[0].route, flights: all.map(({ p }) => p) })).sort((a, b) => b.flights.length - a.flights.length);
}

/** STARs that nobody flies. They go on to the runway like the others. */
function otherStars(used: readonly ArrivalRoute[], { stars, isPoint }: Here): ArrivalRoute[] {
  const tailTo = (runway: string): RoutePoint[] => {
    const like = used.find((way) => way.star && way.runway === runway);
    return like ? tailOf(like.route, like.star).filter((r) => runwayIn(r.name) !== null || isPoint(r.name)) : [landing(runway)];
  };
  return stars
    .filter((star) => star.runway !== '' && !used.some((way) => way.star === star))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((star) => ({ star, runway: star.runway, route: [...star.points.map(point), ...tailTo(star.runway).filter((r) => !star.points.includes(r.name))], flights: [] }));
}

function finals(used: readonly ArrivalRoute[], { runways }: Here): ArrivalRoute[] {
  const isUsed = (runway: string) => used.some((way) => way.route.length === 1 && way.runway === runway);
  return [...new Set(runways)].filter((runway) => !isUsed(runway)).map((runway) => ({ star: undefined, runway, route: [landing(runway)], flights: [] }));
}
