import type { LatLon } from '../geo/coords.ts';
import { milesBetween, onTheWay } from '../geo/great-circle.ts';
import { isSameFix, type Fix, type Leg, type NavData } from './navdata.ts';

/** The way between an airport and the end of a SID or the start of a STAR, as a flight plan has it. */
export interface AirwayTrack {
  fixes: Fix[];
  /** What leads from each fix to the next one: an airway or DCT. */
  ways: string[];
}

const DIRECT = 'DCT';

/** From the end of a SID to an airport. */
export const trackTo = (airport: LatLon, exit: Fix, nav: NavData): AirwayTrack => trackFrom(exit, airport, nav.legsFrom, nav.fixes);

/** From an airport to the start of a STAR. */
export function trackIn(airport: LatLon, entry: Fix, nav: NavData): AirwayTrack {
  const { fixes, ways } = trackFrom(entry, airport, nav.legsTo, nav.fixes);
  return { fixes: fixes.toReversed(), ways: ways.toReversed() };
}

/** As a flight plan says it: `OSTRA Z10 FERNA DCT HAFEN`. */
export function trackText({ fixes, ways }: AirwayTrack): string {
  const isPassed = (i: number) => i > 0 && ways[i] === ways[i - 1] && ways[i] !== DIRECT;
  return fixes.flatMap((fix, i) => (isPassed(i) ? [] : i === 0 ? [fix.name] : [ways[i - 1], fix.name])).join(' ');
}

function trackFrom(start: Fix, airport: LatLon, legsAt: LegsAt, fixes: readonly Fix[]): AirwayTrack {
  const steps = stepsTo(cheapest(start, airport, legsAt));
  const direct = fixesBetween(steps.at(-1)!.fix, airport, fixes);
  return { fixes: [...steps.map((s) => s.fix), ...direct], ways: [...steps.slice(1).map((s) => s.airway), ...direct.map(() => DIRECT)] };
}

type LegsAt = (fix: Fix) => readonly Leg[];

/** A fix that has been reached, and how. */
interface Step {
  fix: Fix;
  airway: string;
  before: Step | undefined;
  /** Flown so far. */
  miles: number;
  /** The shortest way from here to the airport. */
  rest: number;
}

/** A mile without an airway counts as much as this many miles on one. */
const DIRECT_COST = 1.1;
/** Nobody leaves the airways in the first miles, or follows them in the last ones. */
const FIRST_MILES = 120;
const LAST_MILES = 25;
const EARLY_COST = 0.6;

/** The last step of the cheapest way: over the airways to where the flight leaves them, and direct from there. */
function cheapest(start: Fix, airport: LatLon, legsAt: LegsAt): Step {
  const first: Step = { fix: start, airway: '', before: undefined, miles: 0, rest: milesBetween(start, airport) };
  const cost = (step: Step) => step.miles + step.rest * DIRECT_COST + Math.max(0, FIRST_MILES - milesBetween(start, step.fix)) * EARLY_COST;
  const reached = new Map([[keyOf(start), first]]);
  const open = new Set([first]);
  let best = first;
  while (open.size > 0) {
    const step = nearest(open);
    if (step.miles + step.rest >= cost(best)) break;
    open.delete(step);
    if (step.rest >= LAST_MILES && cost(step) < cost(best)) best = step;
    for (const { airway, fix } of legsAt(step.fix)) {
      const next = { fix, airway, before: step, miles: step.miles + milesBetween(step.fix, fix), rest: milesBetween(fix, airport) };
      const known = reached.get(keyOf(fix));
      if (known && known.miles <= next.miles) continue;
      if (known) open.delete(known);
      reached.set(keyOf(fix), next);
      open.add(next);
    }
  }
  return best;
}

const keyOf = ({ name, lat, lon }: Fix): string => `${name} ${lat} ${lon}`;

const nearest = (open: ReadonlySet<Step>): Step => {
  let best: Step | undefined;
  for (const step of open) if (!best || step.miles + step.rest < best.miles + best.rest) best = step;
  return best!;
};

function stepsTo(last: Step): Step[] {
  const steps: Step[] = [];
  for (let step: Step | undefined = last; step; step = step.before) steps.unshift(step);
  return steps;
}

/** The usual distance of two fixes on a direct way. */
const DIRECT_MILES = 130;
/** But never more than this many of them. */
const MOST_FIXES = 8;

/** Fixes for a long way without airways, evenly spread and close to the shortest way. */
function fixesBetween(from: Fix, to: LatLon, fixes: readonly Fix[]): Fix[] {
  const legs = Math.min(MOST_FIXES + 1, Math.round(milesBetween(from, to) / DIRECT_MILES));
  const reach = milesBetween(from, to) / legs / 5;
  return Array.from({ length: Math.max(0, legs - 1) }, (_, i) => fixNear(onTheWay(from, to, (i + 1) / legs), reach, fixes)).filter((fix) => fix !== undefined && !isSameFix(fix, from)) as Fix[];
}

function fixNear(at: LatLon, reach: number, fixes: readonly Fix[]): Fix | undefined {
  const near = fixes.filter((fix) => Math.abs(fix.lat - at.lat) * 60 < reach && milesBetween(fix, at) < reach);
  return near.sort((a, b) => milesBetween(a, at) - milesBetween(b, at))[0];
}
