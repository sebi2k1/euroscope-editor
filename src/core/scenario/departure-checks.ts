import { angleBetween, bearing } from '../geo/coords.ts';
import type { Places } from '../sector/places.ts';
import type { Procedure } from '../sector/procedures.ts';
import { directionsOf } from '../sector/runways.ts';
import type { Runway } from '../sector/sct.ts';
import { bare, wordsOf } from './flight-plan.ts';
import { isOnGround, isVehicle, landsOn, type Plane, type Scenario } from './scenario.ts';

/** Whether it is an IFR departure from an airport that has SIDs, so that its route should begin with one. */
export function needsSid(p: Plane, s: Scenario, procedures: readonly Procedure[]): boolean {
  const { plan, route } = p;
  if (plan?.rules !== 'I' || !route || isVehicle(p) || !isOnGround(p, s)) return false;
  const hasLandedOrStays = landsOn(route) !== null || wordsOf(plan.route).length === 0;
  return !hasLandedOrStays && procedures.some((x) => x.airport === plan.from && x.kind === 'SID');
}

export interface SidProblem {
  rule: 'direction' | 'leads' | 'planned';
  text: string;
}

interface Known {
  places: Places;
  procedures: readonly Procedure[];
  runways: readonly Runway[];
}

/** What speaks against the SID that a departure is going to fly. */
export function sidProblems(p: Plane, sid: Procedure, s: Scenario, known: Known): SidProblem[] {
  return [againstTraffic(sid, s, known), unlikePlan(p, sid, known)].filter((problem) => problem !== undefined);
}

function againstTraffic(sid: Procedure, s: Scenario, { runways }: Known): SidProblem | undefined {
  const own = directionsOf(runways).find((d) => d.runway === sid.runway);
  const inUse = s.ils.flatMap((i) => (i.far ? [bearing(i, i.far)] : []));
  const isAgainst = own && inUse.length > 0 && inUse.every((course) => angleBetween(bearing(own.from, own.to), course) > 90);
  return isAgainst ? { rule: 'direction', text: `${sid.name} is for runway ${sid.runway}` } : undefined;
}

function unlikePlan(p: Plane, sid: Procedure, { places, procedures }: Known): SidProblem | undefined {
  const words = wordsOf(p.plan?.route ?? '').map(bare);
  const planned = procedures.filter((x) => x.kind === 'SID' && x.airport === sid.airport && words.includes(x.name));
  if (planned.length > 0) {
    // One way can have two names.
    const isPlanned = planned.some((x) => x.name === sid.name || x.points.join(' ') === sid.points.join(' '));
    return isPlanned ? undefined : { rule: 'planned', text: `${sid.name}, but the flight plan says ${planned[0].name}` };
  }
  const first = words.find((word) => word !== 'DCT' && places(word, p));
  if (!first || sid.points.some((name) => words.includes(name))) return undefined;
  return { rule: 'leads', text: `${sid.name} ends at ${sid.points.at(-1)}, the flight plan begins with ${first}` };
}
