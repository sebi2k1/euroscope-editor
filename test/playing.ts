import assert from 'node:assert/strict';
import type { LatLon } from '../src/core/geo/coords.ts';
import { expand } from '../src/core/scenario/flight-plan.ts';
import { builtIn } from '../src/core/scenario/performance.ts';
import { roleOf } from '../src/core/scenario/role.ts';
import type { Scenario } from '../src/core/scenario/scenario.ts';
import { sidOf } from '../src/core/scenario/sid-and-star.ts';
import { pointsAhead } from '../src/core/scenario/way.ts';
import type { Airways, Places } from '../src/core/sector/places.ts';
import type { Procedure } from '../src/core/sector/procedures.ts';
import type { Direction } from '../src/core/sector/runways.ts';
import type { Mover } from '../src/core/simulation/planned-flight.ts';
import { play } from '../src/core/simulation/playback.ts';
import type { Rules } from '../src/core/simulation/sequence.ts';
import { example, openEse, openScenario, openSct, textOf } from './helpers.ts';

/** Plays scenarios without the app, for the tests of the core and for what the map has to show. */

/** What a package knows about the way of an aircraft. */
export interface Package {
  place: Places;
  airways: Airways;
  sids: readonly Procedure[];
}

/** Everyone in a scenario with their way, as the app takes it from the package. */
export function moversOf(s: Scenario, home: string | undefined, near: LatLon, { place, airways, sids }: Package): Mover[] {
  const inUse = s.ils.map((i) => i.runway);
  return s.planes.map((plane) => {
    const role = roleOf(plane, s, home);
    const route = plane.route ?? expand(plane.plan?.route ?? '', (name) => place(name) !== undefined, airways).map((name) => ({ name, altitude: '' }));
    const path = pointsAhead(plane, role, route, s, place, near);
    return { plane, role, path, runway: sidOf(route, sids, inUse)?.runway || (plane.plan?.rules === 'I' && path.length > 0 ? inUse[0] : undefined) };
  });
}

export const sct = openSct(example('EDZZ.sct')).model;
const ese = openEse(example('EDZZ.ese')).model;
export const example26 = textOf(example('EDZZ_TWR_26.txt'));
export const RULES: Rules = { radar: 3, scheme: 'ICAO', between: 2 };

export type Changes = readonly (readonly [from: string | RegExp, to: string])[];

/** The example with some of its text replaced. */
export function changedExample(changes: Changes): string {
  let text = example26;
  for (const [from, to] of changes) {
    assert.notEqual(text.replace(from, to), text, String(from));
    text = text.replace(from, to);
  }
  return text;
}

export const directionOf = (s: Scenario) => (runway: string): Direction | undefined => {
  const ils = s.ils.find((i) => i.runway === runway);
  return ils?.far ? { from: ils, to: ils.far } : undefined;
};

export function played(changes: Changes = [], rules: Partial<Rules> = {}, change: (m: Mover) => Mover = (m) => m) {
  const s = openScenario(changedExample(changes)).now();
  const movers = moversOf(s, 'EDZZ', s.ils[0], { place: sct.place, airways: sct.airways, sids: ese.procedures.filter((p) => p.kind === 'SID') }).map(change);
  const p = play(s, movers, directionOf(s), [s.performance, builtIn()], { ...RULES, ...rules });
  const id = (callsign: string) => s.planes.find((x) => x.callsign === callsign)!.id;
  return { ...p, id, landings: p.arrivals.get('26') ?? [], track: (callsign: string) => p.tracks.get(id(callsign)) };
}
