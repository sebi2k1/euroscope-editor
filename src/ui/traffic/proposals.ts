import type { Plane } from '../../core/scenario/scenario.ts';
import type { Taxi } from '../../core/sector/ese.ts';
import type { Procedure } from '../../core/sector/procedures.ts';
import { servicesAt, type Service } from '../../core/traffic/airlines.ts';
import { airportOf } from '../../core/traffic/airports.ts';
import { propose, type FlightRole, type Proposal } from '../../core/traffic/proposals.ts';
import { fitOf, type Fit } from '../../core/traffic/stand-users.ts';
import { app } from '../app.ts';
import type { FlightDraft } from '../state/drafts.ts';
import { kept } from './kept.ts';
import { listedStand } from './stands.ts';

/** Realistic flights for the airport of the scenario. They need to know its traffic, and EuroScope's table of airways. */

const services = (): Service[] => kept('services', () => (app.tables.nav?.hasAirways ? servicesAt(app.scenarios.home ?? '') : []));
export const isTrafficKnown = (): boolean => services().length > 0;

const byCode = (names: [code: string, name: string][]): Map<string, string> => new Map(names.sort(([a], [b]) => a.localeCompare(b)));
/** Names of the airlines that fly here, by their codes. */
export const airlinesHere = (): Map<string, string> => kept('airlines', () => byCode(services().map(({ airline }) => [airline.code, airline.name])));
/** Names of the cities that they fly to, by the codes of the airports. */
export const airportsServed = (): Map<string, string> => kept('airports', () => byCode(services().map(({ airport }) => [airport.code, airport.city])));
/** The aircraft types that they fly. */
export const typesHere = (): string[] => kept('types', () => [...new Set(services().flatMap(({ airline }) => [...airline.types, ...airline.longTypes]))].sort());

/** Whether a flight there can be proposed. */
export const isAirport = (code: string): boolean => airportOf(code) !== undefined || app.tables.place(code) !== undefined;

/** The airport at the other end of a flight. */
export const otherEnd = (p: Plane, role: FlightRole): string => (role === 'departure' ? p.plan?.to : p.plan?.from) ?? '';

/** What a new flight could be, unless too little is known here. It rather isn't like one of the scenario or like those that were refused. */
export function proposalFor(
  role: FlightRole,
  { wishes, refused }: Pick<FlightDraft, 'wishes' | 'refused'>,
  procedure: Procedure | undefined,
  runway: string,
  leadIn: Taxi | undefined,
): Proposal | undefined {
  if (!isTrafficKnown()) return undefined;
  const code = app.scenarios.home!;
  const { lat, lon } = app.scenarios.homeAirport ?? airportOf(code)!;
  const { sids, stars } = app.scenarios.procedures;
  const procedures = (role === 'departure' ? sids : stars).filter((p) => p.runway === runway);
  const known = app.scenarios.traffic!.planes.map((p) => ({ callsign: p.callsign, airport: otherEnd(p, role) }));
  const home = { code, lat, lon, role, procedures, places: app.tables.place, nav: app.tables.nav!, stand: leadIn && listedStand(leadIn), fleet: app.tables.stands?.fleet };
  return propose(wishes, procedure, home, known, refused);
}

/** How a flight suits the stand that a line leads to. Undefined if nothing is known about the stand. */
export function fitAt(leadIn: Taxi, { callsign, type, airport }: Proposal): Fit | undefined {
  const stand = listedStand(leadIn);
  return stand && fitOf(stand, { callsign, type, airport: airport.code }, app.tables.stands?.fleet);
}
