import type { LineDoc, LineId } from '../files/linedoc.ts';
import { placeKey, type Lookup } from '../geo/coords.ts';
import { addTo, byId } from '../lists.ts';
import { ParsedFile } from './cache.ts';
import { parseDefines, type Define } from './colors.ts';
import type { Label } from './ese.ts';
import { splitComment } from './fields.ts';
import { nearestOf, type Airways, type Places } from './places.ts';
import { LINE_SECTIONS, parseLabels, parsePoints, parseRegions, parseRunways, parseSegments, type LineSection, type NamedPoint, type Region, type Runway, type Segment } from './sct.ts';
import type { BadLine, Parsed, Parser } from './section.ts';

const POINT_SECTIONS = ['VOR', 'NDB', 'FIXES', 'AIRPORT'] as const;
type PointSection = (typeof POINT_SECTIONS)[number];
const AIRWAY_SECTIONS = ['HIGH AIRWAY', 'LOW AIRWAY'] as const;

/** What the .sct file contains. */
export class SctModel {
  readonly doc: LineDoc;
  #file: ParsedFile;

  constructor(doc: LineDoc) {
    this.doc = doc;
    this.#file = new ParsedFile(doc);
  }

  get regions(): Region[] {
    return this.#file.all('REGIONS', parseRegions).items;
  }

  region(id: LineId): Region | undefined {
    return byId(this.regions).get(id);
  }

  segments(section: LineSection): Segment[] {
    return this.#segments(section).items;
  }

  geoLine(id: LineId): Segment | undefined {
    return byId(this.segments('GEO')).get(id);
  }

  group(section: LineSection, name: string): Segment[] {
    const groups = this.#file.keep(`groups of ${section}`, this.#file.stateOf([section, ...POINT_SECTIONS]), () => Map.groupBy(this.segments(section), (s) => s.group));
    return groups.get(name) ?? [];
  }

  #segments(section: LineSection): Parsed<Segment> {
    const parse: Parser<Segment> = (doc, s, start) => parseSegments(doc, s, start, this.lookup);
    return this.#file.all(section, parse, POINT_SECTIONS);
  }

  get labels(): Label[] {
    return this.#file.all('LABELS', parseLabels).items;
  }

  label(id: LineId): Label | undefined {
    return byId(this.labels).get(id);
  }

  get runways(): Runway[] {
    return this.#file.all('RUNWAY', parseRunways).items;
  }

  /** Lines that can't be read, in the sections that this app draws. */
  get bad(): BadLine[] {
    return [
      ...this.#file.all('REGIONS', parseRegions).bad,
      ...(Object.keys(LINE_SECTIONS) as LineSection[]).flatMap((s) => this.#segments(s).bad),
      ...this.#file.all('LABELS', parseLabels).bad,
      ...this.#file.all('RUNWAY', parseRunways).bad,
      ...POINT_SECTIONS.flatMap((s) => this.#file.all(s, parsePoints).bad),
    ];
  }

  /** They stand at the top of most files, but can be anywhere. */
  get defines(): Define[] {
    return this.#file.keep('defines', this.#file.state, () => this.doc.sections.flatMap((s) => parseDefines(this.doc, s)));
  }

  /** By their names as written, plus lower case ones for files that mix the two. */
  get #definesByName(): Map<string, Define> {
    return this.#file.keep('defines by name', this.#file.state, () => {
      const loose = this.defines.toReversed().map((d) => [d.name.toLowerCase(), d] as const);
      return new Map([...loose, ...this.defines.map((d) => [d.name, d] as const)]);
    });
  }

  /** What a name of a colour stands for. */
  define(name: string): Define | undefined {
    return this.#definesByName.get(name) ?? this.#definesByName.get(name.toLowerCase());
  }

  color(name: string): number | undefined {
    return /^\d+$/.test(name) ? Number(name) : this.define(name)?.value;
  }

  points(section: PointSection): NamedPoint[] {
    return this.#file.all(section, parsePoints).items;
  }

  get #pointsByName(): Map<string, NamedPoint[]> {
    return this.#file.keep('points', this.#file.stateOf(POINT_SECTIONS), () => Map.groupBy(POINT_SECTIONS.flatMap((s) => this.points(s)), (p) => p.name));
  }

  lookup: Lookup = (name) => this.#pointsByName.get(name)?.[0];

  place: Places = (name, near) => nearestOf(this.#pointsByName.get(name) ?? [], near);

  /** Plugin maps also name thresholds, for example "EDZZ/08". */
  pointOrThreshold: Lookup = (name) => {
    const [airport, end] = name.split('/');
    return this.lookup(name) ?? this.runways.flatMap((r) => (r.airport === airport ? r.ends : [])).find((e) => e.name === end);
  };

  airways: Airways = (airway, point) => {
    const neighbours = this.#file.keep('airways', this.#file.stateOf([...POINT_SECTIONS, ...AIRWAY_SECTIONS]), () =>
      neighboursOnAirways(POINT_SECTIONS.flatMap((s) => this.points(s)), AIRWAY_SECTIONS.flatMap((s) => this.segments(s))),
    );
    return neighbours.get(`${airway} ${point}`) ?? [];
  };

  /** How far magnetic north is east of true north, in degrees. The file has it the other way round: west is positive. */
  get variation(): number {
    const info = this.doc.sections.find((s) => s.name === 'INFO');
    const lines = (info?.ids.slice(1) ?? []).map((id) => splitComment(this.doc.text(id)).data.trim()).filter((text) => text !== '');
    // Latitude, longitude, the miles in a degree of each, and then the variation. The names above them can be left out.
    const position = lines.findIndex((text) => /^[NS]\d/i.test(text));
    return position < 0 ? 0 : -(Number(lines[position + 4]) || 0);
  }
}

/** The file has airways as lines between two positions, without the names of the points. */
function neighboursOnAirways(points: readonly NamedPoint[], segments: readonly Segment[]): Map<string, string[]> {
  const names = new Map(points.toReversed().map((p) => [placeKey(p), p.name]));
  const neighbours = new Map<string, string[]>();
  for (const { group, a, b } of segments) {
    const [from, to] = [names.get(placeKey(a)), names.get(placeKey(b))];
    if (from === undefined || to === undefined) continue;
    addTo(neighbours, `${group} ${from}`, to);
    addTo(neighbours, `${group} ${to}`, from);
  }
  return neighbours;
}
