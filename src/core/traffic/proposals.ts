import type { LatLon } from '../geo/coords.ts';
import { lowest } from '../lists.ts';
import type { Fleet } from '../plugins/aircraft.ts';
import type { Stand } from '../plugins/stands.ts';
import type { Procedure } from '../sector/procedures.ts';
import type { Airline } from './airlines.ts';
import type { Airport } from './airports.ts';
import { trackIn, trackText, trackTo } from './airway-search.ts';
import { candidatesFor, type Candidate, type Wishes } from './candidates.ts';
import { cruiseFor } from './cruise.ts';
import { gateFor, suitedTo, type Gate, type TerminalArea } from './gates.ts';
import { nextCallsign } from './next.ts';
import { fitOf, type Fit } from './stand-users.ts';

export type FlightRole = 'departure' | 'arrival';

/** Where a new flight begins or ends. */
export interface Home extends TerminalArea {
  code: string;
  role: FlightRole;
  /** Where the aircraft stands, if anything is known about it. */
  stand?: Stand;
  fleet?: Fleet;
}

/** A flight that there is already. */
export interface Known {
  callsign: string;
  /** The airport at the other end. */
  airport: string;
}

export interface Proposal {
  callsign: string;
  type: string;
  airport: Airport;
  /** In feet. */
  cruise: number;
  procedure: Procedure | undefined;
  /** The route of the flight plan. */
  plan: string;
  /** Where a departure flies after its SID, as far as that fits into a line. An arrival has none. */
  points: string[];
  /** How it suits the stand. */
  fit?: Fit;
}

type Random = () => number;

/**
 * A flight that could be real: none of the refused ones, one that suits the stand, and rather one that nobody does yet.
 * Undefined if nothing is known about the traffic of the airport.
 */
export function propose(
  wishes: Wishes,
  procedure: Procedure | undefined,
  home: Home,
  known: readonly Known[],
  refused: readonly Known[] = [],
  random: Random = Math.random,
): Proposal | undefined {
  const all = candidatesFor(wishes, home);
  const flights = procedure ? suitedTo(procedure, all, home) : all;
  const flight = pick(bestOf(flights.map((f) => ({ ...f, fit: fitAt(home, f) })), known, refused), random);
  if (!flight) return undefined;
  const { airline, airport, type, fit } = flight;
  const gate = gateFor(flight, procedure, home);
  const [from, to] = home.role === 'departure' ? [home, airport] : [airport, home];
  return {
    callsign: callsignFor(wishes.callsign, airline, known, random),
    type,
    airport,
    cruise: cruiseFor(type, from, to, random),
    procedure: procedure ?? gate?.procedure,
    ...(gate ? wayOver(gate, airport, home) : { plan: '', points: [] }),
    fit,
  };
}

const fitAt = ({ stand, fleet }: Home, { airline, type, airport }: Candidate): Fit | undefined => stand && fitOf(stand, { callsign: airline.code, type, airport: airport.code }, fleet);

/** Ground Radar gives a stand to an airline that it names before all others. */
function bestOf<T extends Candidate & { fit: Fit | undefined }>(flights: readonly T[], known: readonly Known[], refused: readonly Known[]): readonly T[] {
  const against: ((flight: T) => number)[] = [(f) => Number(isIn(refused, f)), ({ fit }) => fit?.misfit ?? 0, (f) => Number(isIn(known, f)), ({ fit }) => Number(!fit?.isNamed)];
  return against.reduce(lowest, flights);
}

const isIn = (list: readonly Known[], { airline, airport }: Candidate): boolean => list.some((k) => k.airport === airport.code && k.callsign.startsWith(airline.code));

/** One of them by chance. Those that there are many of come up more often. */
function pick<T extends Candidate>(flights: readonly T[], random: Random): T | undefined {
  let left = random() * flights.reduce((sum, f) => sum + f.flightsPerDay, 0);
  return flights.find((f) => (left -= f.flightsPerDay) < 0) ?? flights.at(-1);
}

function wayOver({ procedure, fix }: Gate, airport: LatLon, { role, nav }: Home): Pick<Proposal, 'plan' | 'points'> {
  if (role === 'departure') {
    const track = trackTo(airport, fix, nav);
    return { plan: trackText(track), points: fitting(track.fixes.slice(1).map(({ name }) => name)) };
  }
  const star = procedure.name === fix.name ? '' : ` ${procedure.name}`;
  return { plan: trackText(trackIn(airport, fix, nav)) + star, points: [] };
}

/** EuroScope reads 511 characters of a line, and the SID comes before these points. */
const LONGEST_ROUTE = 380;

/** Without the far end of a long way, if it doesn't fit into a line. */
const fitting = (points: string[]): string[] => (points.join(' ').length > LONGEST_ROUTE ? fitting(points.slice(0, -1)) : points);

/** Without I and O, which look like digits. */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function callsignFor(wish: string, { code, callsigns }: Airline, known: readonly Known[], random: Random): string {
  if (!code.startsWith(wish)) return wish;
  const one = <T,>(list: ArrayLike<T>) => list[Math.floor(random() * list.length)];
  const end = one(callsigns).replace(/[#@]/g, (sign, at: number) => one(sign === '@' ? LETTERS : at === 0 ? '123456789' : '0123456789'));
  const taken = known.map((k) => k.callsign);
  return taken.includes(code + end) ? nextCallsign(code + end, taken) : code + end;
}
