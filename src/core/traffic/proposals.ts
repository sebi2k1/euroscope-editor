import type { LatLon } from '../geo/coords.ts';
import { preferred } from '../lists.ts';
import type { Procedure } from '../sector/procedures.ts';
import type { Airline } from './airlines.ts';
import type { Airport } from './airports.ts';
import { trackIn, trackText, trackTo } from './airway-search.ts';
import { candidatesFor, type Candidate, type Wishes } from './candidates.ts';
import { cruiseFor } from './cruise.ts';
import { overGates, type Gate, type TerminalArea } from './gates.ts';
import { nextCallsign } from './next.ts';

export type FlightRole = 'departure' | 'arrival';

/** Where a new flight begins or ends. */
export interface Home extends TerminalArea {
  code: string;
  role: FlightRole;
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
}

type Random = () => number;

/** A flight that could be real, rather one that nobody does yet. Undefined if nothing is known about the traffic of the airport. */
export function propose(wishes: Wishes, procedure: Procedure | undefined, home: Home, known: readonly Known[], random: Random = Math.random): Proposal | undefined {
  const flights = overGates(candidatesFor(wishes, home), procedure, home);
  const flight = pick(preferred(flights, (f) => !isKnown(f, known)), random);
  if (!flight) return undefined;
  const { airline, airport, type, gate } = flight;
  const [from, to] = home.role === 'departure' ? [home, airport] : [airport, home];
  return {
    callsign: callsignFor(wishes.callsign, airline, known, random),
    type,
    airport,
    cruise: cruiseFor(type, from, to, random),
    procedure: procedure ?? gate?.procedure,
    ...(gate ? wayOver(gate, airport, home) : { plan: '', points: [] }),
  };
}

const isKnown = ({ airline, airport }: Candidate, known: readonly Known[]): boolean => known.some((k) => k.airport === airport.code && k.callsign.startsWith(airline.code));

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
