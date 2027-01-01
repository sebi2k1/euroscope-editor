import type { AircraftType, Fleet } from '../plugins/aircraft.ts';
import type { Stand, StandUse } from '../plugins/stands.ts';
import { CARGO } from './airlines-data.ts';

/** Which flights a stand is for, by the rules in Ground Radar's developer guide. What isn't known about a flight never counts against it. */

export interface StandUser {
  /** Or only how it begins. */
  callsign: string;
  type: string;
  /** The airport at the other end. */
  airport: string;
}

export interface Limit {
  /** The first word of the line. */
  kind: LimitKind;
  items: readonly string[];
  isMet: boolean;
}

/** How a flight suits a stand, in that use of the stand which suits it best. */
export interface Fit {
  limits: Limit[];
  /** 0 if all limits are met. Else the more, the worse. */
  misfit: number;
  /** Whether the stand names its airline. */
  isNamed: boolean;
}

export function fitOf(stand: Stand, user: StandUser, fleet: Fleet | undefined): Fit {
  const aircraft = fleet?.types.get(user.type);
  const flight = { ...user, aircraft, use: useOf(user, aircraft, fleet) };
  return stand.uses.map((use) => fitIn(use, flight)).reduce((best, fit) => (isBetter(fit, best) ? fit : best));
}

const isBetter = (a: Fit, b: Fit): boolean => a.misfit < b.misfit || (a.misfit === b.misfit && a.isNamed && !b.isNamed);

function fitIn({ lines }: StandUse, flight: Flight): Fit {
  const limits = [...lines].flatMap(([kind, items]) => (isLimit(kind) ? { kind, items, isMet: RULES[kind](items, flight) !== false } : []));
  return {
    limits,
    misfit: Math.max(0, ...limits.filter((l) => !l.isMet).map(({ kind }) => WEIGHTS[kind] ?? SIZE)),
    isNamed: limits.some(({ kind, isMet }) => kind === 'CALLSIGN' && isMet),
  };
}

/** If no stand is free for a flight, the plugin first gives up the names of airlines, then all but the size. */
const WEIGHTS: Partial<Record<LimitKind, number>> = { CALLSIGN: 1, NOTCALLSIGN: 2, USE: 2, ADEP: 2, NOTADEP: 2, SCHENGEN: 2, 'NON-SCHENGEN': 2, REMARKS: 2 };
const SIZE = 3;

interface Flight extends StandUser {
  aircraft: AircraftType | undefined;
  /** What it flies for, in the letters of a USE line. */
  use: string | undefined;
}

/** What an airline flies for counts more than what its aircraft are usually for. */
function useOf({ callsign }: StandUser, aircraft: AircraftType | undefined, fleet: Fleet | undefined): string | undefined {
  const code = airlineCode(callsign);
  const own = CARGO.has(code) ? 'C' : fleet?.operators.get(code);
  if (own === 'Mil') return 'MTI';
  return own && own !== 'Civ' ? own : aircraft && (aircraft.Use ?? (aircraft.WTC === 'L' ? 'P' : 'A'));
}

/** Empty for a registration such as DCABC, which begins like the callsigns of some airline. */
const airlineCode = (callsign: string): string => /^[A-Z]{3}(?![A-Z])/.exec(callsign)?.[0] ?? '';

/** Undefined if nobody knows. */
type Rule = (items: readonly string[], flight: Flight) => boolean | undefined;

const not = (rule: Rule): Rule => (items, flight) => !rule(items, flight);

const startsWithOne = (beginnings: readonly string[], text: string): boolean => beginnings.some((beginning) => text.startsWith(beginning));
const hasOne = (letters: readonly string[], wanted: string | undefined): boolean | undefined =>
  wanted === undefined ? undefined : [...wanted].some((letter) => letters.join().includes(letter));
/** `20:36` is from 20 to 36, and `36` is all up to 36. */
const isWithin = <T extends number | string>([first, last]: readonly T[], value: T | undefined): boolean | undefined =>
  value === undefined ? undefined : last === undefined ? value <= first : first <= value && value <= last;
const numbers = (items: readonly string[]): number[] => items.map((text) => Number(text.replace(',', '.')));

const airline: Rule = (codes, { callsign }) => startsWithOne(codes, callsign);
const airport: Rule = (codes, { airport }) => startsWithOne(codes, airport);
/** `B7*` is every type that begins with B7. */
const type: Rule = (types, { type }) => types.some((name) => (name.endsWith('*') ? type.startsWith(name.slice(0, -1)) : type === name));
const wake: Rule = (letters, { aircraft }) => hasOne(letters, aircraft?.WTC);
const engine: Rule = (letters, { aircraft }) => hasOne(letters, aircraft?.Description?.[2]);

/** The beginnings of airport codes that the plugin takes for the Schengen area unless its settings say otherwise. */
const SCHENGEN = 'BG BI EB ED EE EF EH EK EL EN EP ES ET EV EY GC LB LD LE LF LG LH LI LJ LK LM LO LP LR LS LZ'.split(' ');
const OUTSIDE = ['ENAS', 'ENSA', 'ENSB'];
const schengen: Rule = (_, { airport }) => startsWithOne(SCHENGEN, airport) && !OUTSIDE.includes(airport);

/** The letters of the aerodrome reference code, by the wingspan in metres that they end before. */
const CODES: [end: number, letter: string][] = [[15, 'A'], [24, 'B'], [36, 'C'], [52, 'D'], [65, 'E'], [80, 'F'], [Infinity, 'G']];
const codeOf = (span: number | undefined): string | undefined => span === undefined ? undefined : CODES.find(([end]) => span < end)![1];

const RULES = {
  CALLSIGN: airline,
  NOTCALLSIGN: not(airline),
  USE: (letters, { use }) => hasOne(letters, use),
  ADEP: airport,
  NOTADEP: not(airport),
  SCHENGEN: schengen,
  'NON-SCHENGEN': not(schengen),
  // New flights have none that a stand could ask for.
  REMARKS: () => false,
  ATYP: type,
  NOTATYP: not(type),
  WTC: wake,
  NOTWTC: not(wake),
  ENGINETYPE: engine,
  NOTENGINETYPE: not(engine),
  CODE: (range, { aircraft }) => isWithin(range, codeOf(aircraft?.Wingspan)),
  WINGSPAN: (range, { aircraft }) => isWithin(numbers(range), aircraft?.Wingspan),
  LENGTH: (range, { aircraft }) => isWithin(numbers(range), aircraft?.Length),
  HEIGHT: (range, { aircraft }) => isWithin(numbers(range), aircraft?.Height),
  MTOW: (range, { aircraft }) => isWithin(numbers(range), aircraft?.MTOW),
} satisfies Record<string, Rule>;

export type LimitKind = keyof typeof RULES;
const isLimit = (kind: string): kind is LimitKind => Object.hasOwn(RULES, kind);
