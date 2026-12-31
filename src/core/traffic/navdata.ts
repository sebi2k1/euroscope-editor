import type { LatLon } from '../geo/coords.ts';
import { addTo } from '../lists.ts';
import { nearestOf, type Airways, type Places } from '../sector/places.ts';

/** A point with a name. Several places on earth can have the same one. */
export interface Fix extends LatLon {
  name: string;
}

/** What leads to or from the next fix of an airway. */
export interface Leg {
  airway: string;
  fix: Fix;
}

interface Neighbour extends Leg {
  /** Whether one may fly there. */
  isOpen: boolean;
}

/** EuroScope's tables of all points and airways of the world, `isec.txt` and `airway.txt`. */
export class NavData {
  #points: Table;
  #ways: Table;
  #fixes: Fix[] | undefined;

  readonly hasAirways: boolean;

  constructor(points: string, ways: string) {
    this.#points = new Table(points);
    this.#ways = new Table(ways);
    this.hasAirways = ways !== '';
  }

  place: Places = (name, near) => nearestOf(fixesIn(this.#points.rows(name)), near);

  /** The names of the next points on both sides. */
  airways: Airways = (airway, point) => [...new Set(this.#ways.rows(point).flatMap((row) => (row[4] === airway ? neighboursIn(row).map((n) => n.fix.name) : [])))];

  /** A point that airways lead over. */
  onAirways = (name: string, near: LatLon): Fix | undefined => nearestOf(fixesIn(this.#ways.rows(name)), near);

  /** Where the airways lead from here. */
  legsFrom = (fix: Fix): Leg[] => this.#neighbours(fix).filter((n) => n.isOpen);

  /** Where the airways to here come from. */
  legsTo = (fix: Fix): Leg[] => this.#neighbours(fix).filter(({ airway, fix: from }) => this.legsFrom(from).some((leg) => leg.airway === airway && isSameFix(leg.fix, fix)));

  /** One point for each name of five letters, for flights that go direct. */
  get fixes(): readonly Fix[] {
    return (this.#fixes ??= fixesIn(this.#ways.names().flatMap((name) => (/^[A-Z]{5}$/.test(name) ? [this.#ways.firstRow(name)] : []))));
  }

  #neighbours = (fix: Fix): Neighbour[] => this.#ways.rows(fix.name).flatMap((row) => (isSameFix(fixIn(row), fix) ? neighboursIn(row) : []));
}

export const isSameFix = (a: Fix, b: Fix): boolean => a.name === b.name && a.lat === b.lat && a.lon === b.lon;

const fixIn = (row: readonly string[], column = 0): Fix => ({ name: row[column], lat: Number(row[column + 1]), lon: Number(row[column + 2]) });
const fixesIn = (rows: readonly (readonly string[])[]): Fix[] => rows.map((row) => fixIn(row)).filter((f) => Number.isFinite(f.lat) && Number.isFinite(f.lon));

/**
 * Columns of `airway.txt`: point, latitude, longitude, a number, airway, level, then five for the point before and five for
 * the one after: name, latitude, longitude, lowest altitude, and Y if one may fly there.
 */
const neighboursIn = (row: readonly string[]): Neighbour[] => [6, 11].flatMap((column) => (row[column] ? [{ airway: row[4], fix: fixIn(row, column), isOpen: row[column + 4] === 'Y' }] : []));

/** A file with columns, and a name at the start of each line. A route needs a few of 370 000 lines, so only those are taken apart. */
class Table {
  #text: string;
  #known: Map<string, number[]> | undefined;
  #rows = new Map<string, string[][]>();

  constructor(text: string) {
    this.#text = text;
  }

  rows(name: string): string[][] {
    let rows = this.#rows.get(name);
    if (!rows) this.#rows.set(name, (rows = (this.#starts.get(name) ?? []).map((start) => this.#row(start))));
    return rows;
  }

  names = (): string[] => [...this.#starts.keys()];
  firstRow = (name: string): string[] => this.#row(this.#starts.get(name)![0]);

  get #starts(): Map<string, number[]> {
    return (this.#known ??= lineStarts(this.#text));
  }

  #row(start: number): string[] {
    const end = this.#text.indexOf('\n', start);
    return this.#text
      .slice(start, end < 0 ? undefined : end)
      .split('\t')
      .map((v) => v.trim());
  }
}

/** Where the lines of each name begin. */
function lineStarts(text: string): Map<string, number[]> {
  const starts = new Map<string, number[]>();
  for (let at = 0, end = 0; end >= 0 && at < text.length; at = end + 1) {
    end = text.indexOf('\n', at);
    const tab = text.indexOf('\t', at);
    if (tab < 0) break;
    if (end < 0 || tab < end) addTo(starts, text.slice(at, tab), at);
  }
  return starts;
}
