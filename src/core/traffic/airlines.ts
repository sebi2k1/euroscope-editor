import { preferred } from '../lists.ts';
import { AIRLINES, FLIGHTS } from './airlines-data.ts';
import { airportOf, type Airport } from './airports.ts';

/** An airline, or a kind of private traffic. What it has more often than the rest is in its lists several times. */
export interface Airline {
  /** What its callsigns begin with. Mostly three letters. */
  code: string;
  name: string;
  types: string[];
  /** What it flies on long distances, if that is something else. */
  longTypes: string[];
  /** How its callsigns can go on after the code, with # for a digit and @ for a letter. */
  callsigns: string[];
}

/** The flights of an airline between two airports. */
export interface Service {
  airline: Airline;
  airport: Airport;
  flightsPerDay: number;
}

export const USUAL_CALLSIGNS = ['#@@', '##@'];
/** In nautical miles. */
const LONG_DISTANCE = 2300;

export const isLongFlight = (miles: number): boolean => miles > LONG_DISTANCE;
export const typesFor = ({ types, longTypes }: Airline, miles: number): string[] => (isLongFlight(miles) && longTypes.length > 0 ? longTypes : types);

/** Who flies between an airport and which others. Nothing is known about most airports. */
export function servicesAt(airport: string): Service[] {
  return linesOf(FLIGHTS[airport] ?? '').flatMap((line) => {
    const [, code, flights, places] = /^(\w+) (\d+): (.+)$/.exec(line)!;
    const all = repeated(places);
    const counts = Map.groupBy(all, (place) => place);
    return [...counts].map(([place, same]) => ({ airline: airlines().get(code)!, airport: airportOf(place)!, flightsPerDay: (Number(flights) * same.length) / all.length }));
  });
}

/** The airline that a callsign belongs to. DLH410 looks like a long flight of Lufthansa, and DLH4KC like a short one. */
export const airlineOf = (callsign: string): Airline | undefined =>
  preferred([...airlines().values()].filter(({ code }) => callsign.startsWith(code)), (airline) => isUsual(callsign, airline)).at(-1);

/** Whether the callsigns of an airline look like this one. */
export const isUsual = (callsign: string, { code, callsigns }: Airline): boolean =>
  callsigns.some((form) => new RegExp(`^${code}${form.replaceAll('#', '[0-9]').replaceAll('@', '[A-Z]')}$`).test(callsign));

let known: Map<string, Airline> | undefined;
const airlines = (): Map<string, Airline> => (known ??= new Map(linesOf(AIRLINES).map(airlineIn).map((airline) => [airline.code, airline])));

function airlineIn(line: string): Airline {
  const [, code, name, types, longTypes = '', callsigns] = /^(\w+) ([^:]+): ([^>[]+)(?:> ([^[]+))?(?:\[(.+)\])?$/.exec(line)!;
  return { code, name, types: repeated(types), longTypes: repeated(longTypes), callsigns: callsigns?.split(' ') ?? USUAL_CALLSIGNS };
}

const linesOf = (text: string): string[] => text.split('\n').filter((line) => line !== '');

/** `A320×2 A321` is short for A320 A320 A321. */
const repeated = (list: string): string[] =>
  (list.match(/\S+/g) ?? []).flatMap((word) => {
    const [name, times = '1'] = word.split('×');
    return Array<string>(Number(times)).fill(name);
  });
