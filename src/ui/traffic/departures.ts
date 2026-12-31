import { placeIn } from '../../core/lists.ts';
import { needsSid, sidProblems } from '../../core/scenario/departure-checks.ts';
import type { Plane } from '../../core/scenario/scenario.ts';
import { exitOf, type Procedure } from '../../core/sector/procedures.ts';
import { app } from '../app.ts';
import { runwaysInUse } from './airport.ts';
import { kept } from './kept.ts';
import { flownBy, pathOf, roleOf, sidFor } from './planes.ts';

/** Where departures take off, and what speaks against the way they go. */

/** Runways that have SIDs: first the ones that the scenario departs from, then the others of its setup. */
export function departureRunways(): string[] {
  return kept('departure runways', () => {
    const used = app.scenarios.traffic!.planes.filter((p) => roleOf(p) === 'departure').map((p) => sidFor(p)?.runway);
    const count = (runway: string) => used.filter((r) => r === runway).length;
    const inSetup = (runway: string) => placeIn(runwaysInUse(), runway);
    const all = [...new Set(app.scenarios.procedures.sids.map((p) => p.runway))].filter((r) => r !== '');
    return all.sort((a, b) => count(b) - count(a) || inSetup(a) - inSetup(b) || a.localeCompare(b));
  });
}

/** The runway that a departure takes: the one of its SID, or else the first one in use. Where visual traffic goes, nobody knows. */
export const runwayFor = (p: Plane): string | undefined => sidFor(p)?.runway || (p.plan?.rules === 'I' && pathOf(p).length > 0 ? runwaysInUse()[0] : undefined);

export const sidsOf = (runway: string): Procedure[] => app.scenarios.procedures.sids.filter((p) => p.runway === runway);

/** The name of a SID without its last two signs, which differ between runways and versions. */
export const stemOf = ({ name }: Procedure): string => name.slice(0, -2);

/** The SID of a runway that leads to the same point as this one, if there is one, best with the same name. */
export function twinOf(sid: Procedure | undefined, runway: string): Procedure | undefined {
  const twins = sid ? sidsOf(runway).filter((s) => exitOf(s) === exitOf(sid)) : [];
  return twins.find((s) => stemOf(s) === stemOf(sid!)) ?? twins[0];
}

/** What speaks against the SID of a departure, or that it has none, in words. */
export const problemsOf = (p: Plane): string[] =>
  kept(`problems ${p.id}`, () => {
    const sid = sidFor(p);
    const procedures = app.scenarios.procedures.sids;
    if (sid) return sidProblems(p, sid, app.scenarios.traffic!, { places: app.tables.place, procedures, runways: app.scenarios.homeAirport?.runways ?? [] }).map((f) => f.text);
    return needsSid(p, app.scenarios.traffic!, procedures) ? [`No SID begins with ${flownBy(p).slice(0, 2).map((r) => r.name).join(' ')}`] : [];
  });

/** Why a departure never leaves its stand. */
export function staysBecause(p: Plane): string {
  const runway = runwayFor(p);
  if (runway) return `No runway ${runway} here`;
  if (p.plan?.rules === 'V') return 'Visual rules, no SID';
  return pathOf(p).length > 0 ? 'No runway in the setup' : 'No route';
}
