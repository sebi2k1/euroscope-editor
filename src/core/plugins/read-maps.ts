import type { LineDoc } from '../files/linedoc.ts';
import { metresPerDegree, type LatLon, type Lookup } from '../geo/coords.ts';
import { Fields, isKnown, NOWHERE } from './fields.ts';
import type { Limits, MapShape, MapStyle, MapSymbol, PluginMap, PluginMaps } from './maps.ts';
import { isKind, workOut } from './places.ts';
import { parseStroke } from './strokes.ts';

/** What a map file can use without defining it. */
export interface Given {
  colors?: ReadonlyMap<string, string>;
  /** From `TopSkySymbols.txt`, which can be read like a map file. */
  symbols?: ReadonlyMap<string, MapSymbol>;
  /** How far magnetic north is east of true north, in degrees. */
  variation?: number;
}

/** Reads the maps of Ground Radar or TopSky. The rules are those of the plugins' own developer guides. */
export function parsePluginMaps(doc: LineDoc, lookup: Lookup = () => undefined, given: Given = {}): PluginMaps {
  const reader = new MapReader(lookup, given);
  for (const id of doc.order()) {
    const line = splitLine(doc.text(id));
    if (line) reader.read(line);
  }
  return { maps: reader.maps, symbols: reader.symbols, skipped: reader.skipped };
}

/** `TEXT/LC:N050.00.00.000:E010.00.00.000:Tower` has the key TEXT and the option LC. */
interface Line {
  key: string;
  option: string | undefined;
  fields: string[];
}

function splitLine(text: string): Line | null {
  const line = text.replace(/^[\ufeff\s]+/, '');
  if (line === '' || /^[{};/]/.test(line)) return null;
  // Real files also list plain positions, without the word COORD.
  if (/^[NS]\d/i.test(line)) return { key: 'COORD', option: undefined, fields: line.trim().split(/[\s:]+/) };
  const [head, ...fields] = line.split(':');
  const [key, option] = head.trim().toUpperCase().split('/');
  return { key, option, fields };
}

const DASHES: Record<string, readonly number[]> = {
  DASH: [8, 4],
  ALTERNATE: [1, 1],
  DOT: [2, 3],
  DASHDOT: [8, 3, 2, 3],
  DASHDOTDOT: [8, 3, 2, 3, 2, 3],
};

const HATCHES = ['/', '\\', 'X', '+', '-', '|'];
/** The same for the numbers of COORDPOLY, from E0 on. */
const HATCHES_BY_NUMBER = ['-', '|', '\\', '/', '+', 'X'];

const RUNWAY_WIDTH = 45;

/** What the lines of a map have set for those that follow. */
interface Pen extends Limits {
  style: MapStyle;
  align: string;
  /** Of texts, in pixels. */
  size: number;
}

const PEN: Pen = { style: { line: '#888', fill: '#888', width: 1, dash: [] }, zoom: [], asr: null, align: 'CC', size: 11 };

/** Lines that only matter to the plugin's own logic. */
const LOGIC = new Set([
  'RESTRICTION', 'GROUP', 'BLOCKS', 'LIMITS', 'RWYCLOSEDARR', 'RWYCLOSEDDEP', 'OTHER_MAP_ACT', 'GLOBAL',
  'SCREEN-SPECIFIC', 'DEFAULT_GLOBAL', 'DEFAULT_SCREEN-SPECIFIC', 'FONTSTYLE', 'SCTFILEPATH', 'OVERRIDE_SCT_MAP',
  'FILTER_ID', 'FILTER_ID_OFF', 'FILTER_CALLSIGN', 'FILTER_CALLSIGN_OFF',
]);

type Area = Extract<MapShape, { t: 'area' }>;

/** Takes the lines of a file one after the other. Each one builds on what those before it have set. */
class MapReader {
  readonly maps: PluginMap[] = [];
  readonly symbols: Map<string, MapSymbol>;
  readonly skipped = new Map<string, number>();

  readonly #lookup: Lookup;
  readonly #variation: number;
  readonly #colors: Map<string, string>;
  readonly #dashes = new Map(Object.entries(DASHES));
  #map: PluginMap | null = null;
  #symbol: MapSymbol | null = null;
  #defaultAlign = PEN.align;
  #pen = PEN;
  /** The places listed so far. They belong to the COORDTYPE line above them, or to the COORDLINE or COORDPOLY line below. */
  #places: LatLon[] = [];
  #last = NOWHERE;
  #inArea = false;

  constructor(lookup: Lookup, { colors, symbols, variation = 0 }: Given) {
    this.#lookup = lookup;
    this.#variation = variation;
    this.#colors = new Map(colors);
    this.symbols = new Map(symbols);
  }

  readonly #readers: Record<string, (fields: Fields, line: Line) => void> = {
    COLORDEF: (f) => this.#defineColor(f),
    LINESTYLEDEF: (f) => this.#defineDashes(f),
    SYMBOLDEF: (f) => this.#defineSymbol(f),
    MAP: (f) => this.#startMap(f),
    FOLDER: (f) => this.#describe({ folder: f.raw() }),
    AIRPORT: (f) => this.#describe({ airports: listIn(f.text()) }),
    LAYER: (f) => this.#describe({ layer: f.number() || 1 }),
    HIDDEN: () => this.#describe({ hidden: true }),
    ACTIVE: (_, line) => this.#addCondition(line),
    AND_ACTIVE: (_, line) => this.#addCondition(line),
    ZOOM: (f) => this.#set({ zoom: [...this.#pen.zoom, f.number() || 0] }),
    FILTER_ASR: (f) => this.#filterBy(listIn(f.text())),
    ASRDATA: (f) => this.#filterBy(listIn(f.text())),
    FILTER_ASR_OFF: () => this.#set({ asr: null }),
    FILTERS_OFF: () => this.#set({ asr: null }),
    COLOR: (f) => this.#setColors(f),
    STYLE: (f) => this.#setStyle(f),
    TEXTALIGN: (f) => this.#setAlign(f),
    FONTSIZE: (f) => this.#set({ size: sizeOf(f.text(), f.number() || 0) }),
    SCTDATA: (_, line) => this.#addSector(line, true),
    SCTFILEDATA: (_, line) => this.#addSector(line, line.option === 'MONO'),
    COORDTYPE: (f) => this.#startArea(f),
    COORD: (f) => this.#addPlace(f.place()),
    COORDLINE: (f) => this.#closeList(f, false),
    COORDPOLY: (f) => this.#closeList(f, true),
    LINE: (f) => this.#addLine(f),
    RWY_AREA: (f) => this.#addRunway(f),
    TEXT: (f, line) => this.#addText(f, line),
    SYMBOL: (f, line) => (line.fields.length === 1 ? this.#defineSymbol(f) : this.#addSymbol(f, line)),
  };

  read(line: Line): void {
    if (this.#inArea && !/^COORD($|_)/.test(line.key)) this.#forgetPlaces();
    const stroke = this.#symbol && parseStroke(line.key, line.fields);
    if (stroke) this.#symbol!.push(stroke);
    else if (/DEF$/.test(line.key) && !line.fields[0]?.trim()) this.#skip(`${line.key} without a name`);
    else if (Object.hasOwn(this.#readers, line.key)) this.#readers[line.key](new Fields(line.fields, this.#lookup), line);
    else if (line.key.startsWith('COORD_')) this.#workOutPlaces(line);
    else if (!LOGIC.has(line.key)) this.#skip(line.key);
  }

  #skip(what: string): void {
    this.skipped.set(what, (this.skipped.get(what) ?? 0) + 1);
  }

  #set(change: Partial<Pen>): void {
    this.#pen = { ...this.#pen, ...change };
  }

  #defineColor(f: Fields): void {
    this.#colors.set(f.name(), [f.number(), f.number(), f.number()].map((part) => part || 0).join(','));
  }

  #defineDashes(f: Fields): void {
    const [name, , , lengths] = [f.name(), f.text(), f.text(), f.text()];
    this.#dashes.set(name, lengths.split(',').map(Number).filter((length) => length > 0));
  }

  /** In TopSkySymbols.txt, a SYMBOL line without a place does the same. */
  #defineSymbol(f: Fields): void {
    this.#symbol = [];
    this.symbols.set(f.name(), this.#symbol);
  }

  #startMap(f: Fields): void {
    this.#map = { name: f.raw(), folder: '', airports: [], layer: 1, displays: f.text() || 'GT2', active: [], hidden: false, shapes: [] };
    this.maps.push(this.#map);
    this.#symbol = null;
    this.#pen = { ...PEN, align: this.#defaultAlign };
    this.#forgetPlaces();
  }

  #describe(change: Partial<PluginMap>): void {
    if (this.#map) Object.assign(this.#map, change);
  }

  #addCondition(line: Line): void {
    this.#map?.active.push(line.fields.join(':'));
  }

  #filterBy(names: string[]): void {
    this.#set({ asr: names.includes('*') ? null : names });
  }

  #setColors(f: Fields): void {
    const { style } = this.#pen;
    const line = this.#color(f.name()) ?? style.line;
    this.#set({ style: { ...style, line, fill: this.#color(f.name()) ?? line } });
  }

  /** `NAME`, or `NAME/128` for one that lets half of the light through. */
  #color(spec: string): string | null {
    const [name, alpha] = spec.split('/');
    const rgb = this.#colors.get(name);
    if (!rgb) return null;
    return alpha === undefined ? `rgb(${rgb})` : `rgba(${rgb},${(Number(alpha) / 255).toFixed(3)})`;
  }

  #setStyle(f: Fields): void {
    const [name] = f.name().split('/');
    const width = name === 'NULL' ? 0 : f.number() || 1;
    this.#set({ style: { ...this.#pen.style, width, dash: this.#dashes.get(name) ?? [] } });
  }

  /** Before the first map, it counts for all of them. */
  #setAlign(f: Fields): void {
    this.#set({ align: f.name() || this.#pen.align });
    if (!this.#map) this.#defaultAlign = this.#pen.align;
  }

  /** `SCTDATA:REGIONS\Name`. The lateral limits of sectors are in the .ese file, so they aren't drawn. */
  #addSector({ key, fields }: Line, mono: boolean): void {
    const [first, ...name] = fields.join(':').split('\\');
    const section = first.trim().toUpperCase();
    if (section.startsWith('SECTOR')) this.#skip(`${key}:${section}`);
    else this.#add({ t: 'sector', section, name: name.length > 0 ? name.join('\\') : undefined, mono });
  }

  /** The places that follow are added to the area later on. */
  #startArea(f: Fields): void {
    const [, how, hatch] = [f.text(), f.name(), f.text()];
    this.#forgetPlaces();
    this.#inArea = true;
    if (how === 'NONE') return;
    this.#addArea({
      pts: this.#places,
      filled: how.startsWith('REGION') ? 1 : 0,
      outlined: how !== 'REGION_FILLONLY',
      closed: how !== 'POLYLINE',
      hatch: HATCHES.includes(hatch) ? hatch : '',
    });
  }

  #addPlace(place: LatLon): void {
    this.#last = place;
    if (isKnown(place)) this.#places.push(place);
    else this.#skip('COORD with an unknown point');
  }

  #workOutPlaces({ key, fields }: Line): void {
    const kind = key.slice('COORD_'.length);
    const line = { fields: new Fields(fields, this.#lookup), last: this.#last, variation: this.#variation };
    if (!isKind(kind)) this.#skip(key);
    for (const place of (isKind(kind) && workOut(kind, line)) || [NOWHERE]) this.#addPlace(place);
  }

  #forgetPlaces(): void {
    this.#places = [];
    this.#last = NOWHERE;
    this.#inArea = false;
  }

  /** The pattern is how much is filled in percent, or a hatch such as `E3`. */
  #closeList(f: Fields, closed: boolean): void {
    const pattern = f.name();
    const hatch = HATCHES_BY_NUMBER[Number(/^E(\d+)$/.exec(pattern)?.[1])] ?? '';
    const filled = hatch === '' ? (Number(pattern) || 0) / 100 : 1;
    if (this.#places.length > 1) this.#addArea({ pts: this.#places, filled, closed, hatch });
    this.#forgetPlaces();
  }

  #addLine(f: Fields): void {
    const pts = [f.place(), f.place()];
    if (pts.every(isKnown)) this.#addArea({ pts, closed: false });
    else this.#skip('LINE with an unknown point');
  }

  #addRunway(f: Fields): void {
    const [a, b] = [f.place(), f.place()];
    if (isKnown(a) && isKnown(b)) this.#addArea({ pts: strip(a, b, f.number() || RUNWAY_WIDTH), filled: 1, outlined: false });
    else this.#skip('RWY_AREA with an unknown point');
  }

  #addText(f: Fields, line: Line): void {
    const at = f.place();
    if (isKnown(at)) this.#addLabel(at, f, line);
    else this.#skip('TEXT with an unknown point');
  }

  #addSymbol(f: Fields, line: Line): void {
    const [symbol, at] = [f.name(), f.place()];
    if (!isKnown(at)) return this.#skip('SYMBOL with an unknown point');
    this.#add({ t: 'symbol', at, symbol });
    this.#addLabel(at, f, line);
  }

  #addLabel(at: LatLon, f: Fields, { option }: Line): void {
    const { align, size } = this.#pen;
    const text = f.raw();
    if (text !== '') this.#add({ t: 'text', at, text, align: option ?? align, dx: f.number() || 0, dy: f.number() || 0, size });
  }

  #addArea(area: Pick<Area, 'pts'> & Partial<Area>): void {
    this.#add({ t: 'area', filled: 0, outlined: true, closed: true, hatch: '', ...area });
  }

  #add<T extends { t: MapShape['t'] }>(shape: T): void {
    const { style, zoom, asr } = this.#pen;
    this.#map?.shapes.push({ ...shape, style, zoom, asr } as unknown as MapShape);
  }
}

const listIn = (text: string): string[] => text.split(',').map((item) => item.trim());

const sizeOf = (how: string, n: number): number => ({ '=': n, '+': PEN.size + n, '-': PEN.size - n, '*': PEN.size * n })[how] || PEN.size;

/** A rectangle along a line, `width` metres wide. */
function strip(a: LatLon, b: LatLon, width: number): LatLon[] {
  const scale = metresPerDegree(a.lat);
  const [x, y] = [(b.lon - a.lon) * scale.lon, (b.lat - a.lat) * scale.lat];
  const length = Math.hypot(x, y) || 1;
  const [lon, lat] = [((-y / length) * width) / 2 / scale.lon, ((x / length) * width) / 2 / scale.lat];
  return [
    { lat: a.lat + lat, lon: a.lon + lon },
    { lat: b.lat + lat, lon: b.lon + lon },
    { lat: b.lat - lat, lon: b.lon - lon },
    { lat: a.lat - lat, lon: a.lon - lon },
  ];
}
