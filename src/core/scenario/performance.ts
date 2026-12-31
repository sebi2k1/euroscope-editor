import { addTo } from '../lists.ts';
import { PERFORMANCE } from './performance-data.ts';

/**
 * How fast an aircraft type flies, as EuroScope's simulator has it from AircraftPerformance.txt, in blocks of
 * `PERFAC:type` and `PERFLINE:level:climb:cruise:descent:climb Mach:cruise Mach:descent Mach:climb rate:descent rate`.
 * A scenario can have such blocks too. https://www.euroscope.hu/install/changes.html, 18 March 2009
 */
export interface Row {
  /** Flight level. */
  level: number;
  /** Indicated speeds in knots, or a Mach number in hundredths as a negative number. */
  climb: number;
  cruise: number;
  descent: number;
  /** The highest climb and descent rate in feet a minute. */
  up: number;
  down: number;
}
export type Phase = 'climb' | 'cruise' | 'descent';
/** The lowest level first. */
export type Performance = readonly Row[];
/** By aircraft type. */
export type Table = ReadonlyMap<string, Performance>;

/** Nobody flies at more knots of indicated speed than this. VATSIM's table has two types with more, both plainly mistyped. */
export const FASTEST = 600;

/** Reads the blocks in a file. Of a type that is in it twice, the later one counts. Types with impossible speeds are left out. */
export function parsePerformance(text: string): Table {
  const blocks = new Map<string, Row[]>();
  let type: string | undefined;
  for (const line of text.split(/\r?\n/)) {
    const [word, ...f] = line.split(':').map((v) => v.trim());
    if (word === 'PERFAC') {
      type = (f[0] ?? '').toUpperCase();
      blocks.delete(type);
    } else if (word === 'PERFLINE' && type) {
      const row = rowOf(f);
      if (row) addTo(blocks, type, row);
    }
  }
  const usable = [...blocks].filter(([, rows]) => rows.every((r) => Math.max(r.climb, r.cruise, r.descent) <= FASTEST));
  return new Map(usable.map(([type, rows]) => [type, rows.sort((a, b) => a.level - b.level)]));
}

function rowOf(f: readonly string[]): Row | undefined {
  if (f.length < 9) return undefined;
  const [level, ...values] = f.map(Number);
  const speed = (i: number) => values[i] || -values[i + 3];
  const row = { level, climb: speed(0), cruise: speed(1), descent: speed(2), up: values[6], down: values[7] };
  return Object.values(row).every(Number.isFinite) && row.climb && row.cruise && row.descent ? row : undefined;
}

const LEVELS = [30, 50, 100, 150, 200, 250, 300, 350, 400];
let own: Table | undefined;

/** VATSIM's public table, for scenarios without a package. */
export function builtIn(): Table {
  own ??= new Map(PERFORMANCE.trim().split('\n').map(typeIn));
  return own;
}

function typeIn(line: string): [type: string, rows: Performance] {
  const at = line.indexOf(' ');
  const rows = line.slice(at + 1).split(',').map((row, i) => {
    const [climb, cruise, descent, up, down] = row.split(' ').map(Number);
    return { level: LEVELS[i], climb, cruise, descent, up, down };
  });
  return [line.slice(0, at), rows];
}

/** Types that the public table doesn't have, and one that flies like them. */
const LIKE: Record<string, string> = { B722: 'MD82', C25A: 'C525', B77L: 'B772', B77F: 'B772', E290: 'E190', E295: 'E195', BE4W: 'BE40', B300: 'BE30', DC3: 'DHC6', DHC4: 'DHC6', DA64: 'DA42', JS14: 'JS41' };

/** How a type flies, and which type and table that is from. */
export interface Speeds {
  like: string;
  table: Table;
  rows: Performance;
}

/** What a type flies like: from the first table that has it. An unknown type flies like an A320, or like a C172 if it is small. */
export function performanceOf(type: string, tables: readonly Table[], small: boolean): Speeds {
  for (const like of [type, LIKE[type]]) {
    for (const table of like ? tables : []) {
      const rows = table.get(like);
      if (rows) return { like, table, rows };
    }
  }
  const like = small ? 'C172' : 'A320';
  return { like, table: builtIn(), rows: builtIn().get(like)! };
}
