import { isInside } from '../geo/area.ts';
import { angleBetween, distance, type LatLon } from '../geo/coords.ts';
import { Fields } from './fields.ts';

/** The stands of Ground Radar, from `GRpluginStands.txt`. */

export interface Stand {
  name: string;
  /** One for each kind of flights that it is for. */
  uses: StandUse[];
}

export interface StandUse {
  circle?: { centre: LatLon; radius: number };
  /** Of the area, if it is no circle. */
  corners: LatLon[];
  /** The direction in which aircraft stand there, give or take the tolerance. */
  heading?: { degrees: number; tolerance: number };
  /** Its other lines, such as `CALLSIGN:KLM,AFR` or `CODE:C`, by their first word. */
  lines: Map<string, string[]>;
}

/** A COPY of a stand begins without these, and only these can take several lines. */
const NOT_COPIED = new Set(['CALLSIGN', 'NOTCALLSIGN', 'ADEP', 'NOTADEP', 'SCHENGEN', 'NON-SCHENGEN', 'VIA', 'NOTVIA', 'REMARKS', 'NOTREMARKS']);
const USUAL_TOLERANCE = 20;

type Groups = ReadonlyMap<string, readonly string[]>;

/** A stand can be there several times, either as a COPY or with a line of its own. */
export function parseStands(text: string): Stand[] {
  const lines = text.split(/\r?\n/).map((line) => line.replace(/\/\/.*/, '').split(':').map((part) => part.trim()));
  const groups: Groups = new Map(lines.filter(([key]) => key === 'GROUP').map(([, name, ...items]) => [`GROUP_${name}`, itemsIn(items)]));
  const all: { airport: string; name: string; use: StandUse }[] = [];
  for (const [key, ...values] of lines) {
    const last = all.at(-1);
    if (key === 'STAND') all.push({ airport: values[0], name: values[1] ?? '', use: useOf(values.slice(2)) });
    else if (key === 'COPY' && last) all.push({ ...last, use: copyOf(last.use) });
    else if (last) readLine(last.use, key, values, groups);
  }
  const stands = Map.groupBy(all, ({ airport, name }) => `${airport}:${name}`);
  return [...stands.values()].map((same) => ({ name: same[0].name, uses: same.map(({ use }) => use) }));
}

const fieldsOf = (values: readonly string[]): Fields => new Fields(values, () => undefined);

/** `STAND:EDZZ:12:N050.00.00.000:E010.00.00.000:25`. Without a radius, lines with the corners follow. */
function useOf(area: readonly string[]): StandUse {
  const fields = fieldsOf(area);
  const circle = { centre: fields.place(), radius: fields.number() };
  return { corners: [], lines: new Map(), ...(circle.radius > 0 && { circle }) };
}

const copyOf = ({ corners, lines, ...use }: StandUse): StandUse => ({ ...use, corners: [...corners], lines: new Map([...lines].filter(([key]) => !NOT_COPIED.has(key))) });

function readLine(use: StandUse, key: string, values: readonly string[], groups: Groups): void {
  if (key === 'COORD') use.corners.push(fieldsOf(values).place());
  else if (key === 'HEADING') use.heading = { degrees: Number(values[0]), tolerance: Number(values[1] || USUAL_TOLERANCE) };
  else use.lines.set(key, [...(NOT_COPIED.has(key) ? (use.lines.get(key) ?? []) : []), ...itemsIn(values).flatMap((item) => groups.get(item) ?? item)]);
}

/** Commas divide the items. Between digits it is a decimal one, as in `WINGSPAN:34,3`. */
const itemsIn = (values: readonly string[]): string[] =>
  values.flatMap((value) => value.split(/(?<!\d),|,(?!\d)/)).map((item) => item.trim()).filter((item) => item !== '');

/**
 * The stand that an aircraft is on, with its uses in that direction. Where stands overlap, it is the one that the line on
 * the ground is named after. Some packages write G12 there for stand 12.
 */
export function standAt(stands: readonly Stand[], at: LatLon, heading: number, line: string): Stand | undefined {
  const here = stands.map(({ name, uses }) => ({ name, uses: uses.filter((use) => isOn(use, at, heading)) })).filter(({ uses }) => uses.length > 0);
  return here.find(({ name }) => name === line) ?? here.find(({ name }) => line.endsWith(name)) ?? here[0];
}

const isOn = ({ circle, corners, heading }: StandUse, at: LatLon, degrees: number): boolean =>
  (circle ? distance(circle.centre, at) <= circle.radius : isInside(at, corners)) && (!heading || angleBetween(heading.degrees, degrees) <= heading.tolerance);
