import type { LineDoc, LineId, Section } from '../files/linedoc.ts';
import { isOnEarth, type LatLon, type Lookup } from '../geo/coords.ts';
import { isDefine } from './colors.ts';
import type { Label, Vertex } from './ese.ts';
import { NO_SHIFT } from './offset.ts';
import { dataLines, type BadLine, type DataLine, type Parsed } from './section.ts';
import { labelSpans, mentionsLatitude, placeOf, positionsIn } from './spans.ts';

/** One filled polygon. Later ones cover earlier ones, so their order in the file is data. */
export interface Region {
  /** The line that starts the polygon (its colour line). */
  id: LineId;
  /** The `REGIONNAME` line right above it, if it has one of its own. */
  nameLine: LineId | null;
  name: string;
  color: string;
  pts: Vertex[];
}

/** One line of a `[GEO]`-like section. */
export interface Segment {
  id: LineId;
  group: string;
  color: string;
  a: LatLon;
  b: LatLon;
}

export interface Runway {
  id: LineId;
  airport: string;
  /** Name as a screen file writes it, for example "EDZZ Example 08-26". */
  label: string;
  ends: [RunwayEnd, RunwayEnd];
}

interface RunwayEnd extends LatLon {
  name: string;
}

export interface NamedPoint extends LatLon {
  id: LineId;
  name: string;
}

/** Sections whose lines have the same form as `[GEO]`, and what a screen file calls them. */
export const LINE_SECTIONS = {
  GEO: 'Geo',
  ARTCC: 'ARTCC boundary',
  'ARTCC HIGH': 'ARTCC high boundary',
  'ARTCC LOW': 'ARTCC low boundary',
  SID: 'Sids',
  STAR: 'Stars',
  'HIGH AIRWAY': 'High airways',
  'LOW AIRWAY': 'Low airways',
} as const;
export type LineSection = keyof typeof LINE_SECTIONS;

/** Screens list the labels of a .sct file as free text of this group. */
const SCT_LABEL_GROUP = 'SCT2';

const wordsOf = (text: string): string[] => text.match(/\S+/g) ?? [];

export function parseSegments(doc: LineDoc, section: Section, start = NO_SHIFT, lookup?: Lookup): Parsed<Segment> {
  const items: Segment[] = [];
  const bad: BadLine[] = [];
  // Lines without a name of their own belong to the last name. Screens show "GEO" where there was none.
  let group = section.name;
  for (const { id, data, shift } of dataLines(doc, section, start, bad)) {
    const spans = positionsIn(data, 2, lookup);
    const [a, b] = spans?.positions.map((p) => placeOf(data, p, shift, lookup)) ?? [];
    if (spans && a && b) {
      group = spans.prefix.trim() || group;
      items.push({ id, group, color: spans.color ? data.slice(...spans.color) : '', a, b });
    } else if (isDefine(data)) continue;
    else if (mentionsLatitude(data) || isRegionName(data)) bad.push({ line: id, why: 'This line can’t be read as two positions.' });
    // A name alone on its line starts a group. Lines of airways with unknown points look the same.
    else if (section.name === 'GEO') group = data.trim();
    else bad.push({ line: id, why: 'This line names a point that isn’t defined in the file.' });
  }
  return { items, bad };
}

const isRegionName = (data: string): boolean => /^\s*REGIONNAME\b/i.test(data);

/** One word alone on a line. The points of the polygon follow. */
const isColor = (data: string): boolean => wordsOf(data).length === 1 && !/^[\d.]+$/.test(data.trim());

export function parseRegions(doc: LineDoc, section: Section, start = NO_SHIFT): Parsed<Region> {
  const { items, bad, read } = new RegionReader(section.name);
  for (const line of dataLines(doc, section, start, bad)) read(line);
  return { items, bad };
}

/** Name and colour of a polygon are on lines of their own, or stand in front of its first point. */
class RegionReader {
  readonly items: Region[] = [];
  readonly bad: BadLine[] = [];
  #name: string;
  #nameLine: LineId | null = null;
  #current: Region | undefined;

  constructor(name: string) {
    this.#name = name;
  }

  read = ({ id, data, shift }: DataLine): void => {
    const spans = positionsIn(data, 1);
    if (spans) this.#readPoint(id, spans.prefix, placeOf(data, spans.positions[0], shift));
    else if (isRegionName(data)) this.#readName(id, data);
    else if (isDefine(data)) return;
    else if (isColor(data)) this.#begin(id, data.trim());
    else this.bad.push({ line: id, why: 'This line can’t be read as a position.' });
  };

  #readName(id: LineId, data: string): void {
    this.#name = data.trim().slice('REGIONNAME'.length).trim();
    this.#nameLine = id;
    this.#current = undefined;
  }

  #readPoint(id: LineId, prefix: string, at: LatLon | null): void {
    if (!at) {
      this.bad.push({ line: id, why: 'This coordinate can’t be read.' });
      return;
    }
    // One word is the colour. With two, the first is the region name (the older way to write it).
    const [first, second] = wordsOf(prefix);
    if (second !== undefined) this.#name = first;
    if (first !== undefined) this.#begin(id, second ?? first);
    if (!this.#current) {
      this.bad.push({ line: id, why: 'This polygon starts without a colour.' });
      this.#begin(id, '');
    }
    this.#current!.pts.push({ line: id, ...at });
  }

  #begin(id: LineId, color: string): void {
    this.#current = { id, nameLine: this.#nameLine, name: this.#name, color, pts: [] };
    this.#nameLine = null;
    this.items.push(this.#current);
  }
}

export function parseLabels(doc: LineDoc, section: Section, start = NO_SHIFT): Parsed<Label> {
  const items: Label[] = [];
  const bad: BadLine[] = [];
  for (const { id, shift } of dataLines(doc, section, start, bad)) {
    const line = doc.text(id);
    const text = /^\s*"([^"]*)"/.exec(line)?.[1];
    const spans = labelSpans(line);
    const at = spans && placeOf(line, spans.positions[0], shift);
    if (text === undefined || !at) bad.push({ line: id, why: 'This label can’t be read.' });
    else items.push({ id, ...at, group: SCT_LABEL_GROUP, text, color: spans.color ? line.slice(...spans.color) : '' });
  }
  return { items, bad };
}

export function parseRunways(doc: LineDoc, section: Section, start = NO_SHIFT): Parsed<Runway> {
  const items: Runway[] = [];
  const bad: BadLine[] = [];
  for (const { id, data, shift } of dataLines(doc, section, start, bad)) {
    const spans = positionsIn(data, 2);
    const [one, other] = wordsOf(spans?.prefix ?? '');
    const [a, b] = spans?.positions.map((p) => placeOf(data, p, shift)) ?? [];
    if (!spans || other === undefined || !a || !b) {
      bad.push({ line: id, why: 'This runway can’t be read.' });
      continue;
    }
    const owner = wordsOf(data.slice(spans.positions[1].lon[1]));
    items.push({
      id,
      airport: owner[0] ?? '',
      label: [...owner, `${one}-${other}`].join(' '),
      ends: [
        { name: one, ...a },
        { name: other, ...b },
      ],
    });
  }
  return { items, bad };
}

/** Airports, fixes, VORs and NDBs: a name first, a position somewhere after it. */
export function parsePoints(doc: LineDoc, section: Section, start = NO_SHIFT): Parsed<NamedPoint> {
  const items: NamedPoint[] = [];
  const bad: BadLine[] = [];
  for (const { id, data, shift } of dataLines(doc, section, start, bad)) {
    const spans = positionsIn(data, 1);
    const at = spans && placeOf(data, spans.positions[0], shift);
    const [name = ''] = wordsOf(spans?.prefix ?? '');
    if (at && isOnEarth(at)) items.push({ id, name, ...at });
  }
  return { items, bad };
}
