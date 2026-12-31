import { addTo } from '../lists.ts';
import { bearing, between, metresPerDegree, nearestToOrigin, type LatLon } from './coords.ts';

interface Stretch<T> {
  line: T;
  segment: number;
  ax: number;
  ay: number;
  dx: number;
  dy: number;
}

/** The place on a line that is nearest to another place. */
export interface Near<T> {
  line: T;
  /** Where on the line, by the number of the point before it. */
  segment: number;
  at: LatLon;
  metres: number;
}

/** The direction of the line there. */
export const headingAt = ({ line, segment }: Near<{ pts: readonly LatLon[] }>): number => bearing(line.pts[segment], line.pts[segment + 1]);

/** The size of the squares that the lines are sorted into, in metres. */
const CELL = 32;

/** The lines of one airport, to ask which of them are near a place. */
export class Lines<T extends { pts: readonly LatLon[] }> {
  #cells = new Map<number, Stretch<T>[]>();
  #origin: LatLon;
  #scale: LatLon;

  constructor(origin: LatLon, lines: Iterable<T> = []) {
    this.#origin = origin;
    this.#scale = metresPerDegree(origin.lat);
    for (const line of lines) this.add(line);
  }

  add(line: T): void {
    for (const stretch of this.#stretches(line)) for (const cell of cellsOf(stretch)) addTo(this.#cells, cell, stretch);
  }

  delete(line: T): void {
    for (const stretch of this.#stretches(line)) {
      for (const cell of cellsOf(stretch)) this.#cells.set(cell, this.#cells.get(cell)?.filter((s) => s.line !== line) ?? []);
    }
  }

  /** The nearest place of every line within so many metres, the nearest line first. */
  near(p: LatLon, within: number): Near<T>[] {
    const best = new Map<T, Near<T>>();
    for (const { line, segment, part, metres } of this.#around(p, within)) {
      if (metres >= (best.get(line)?.metres ?? Infinity)) continue;
      best.set(line, { line, segment, at: between(line.pts[segment], line.pts[segment + 1], part), metres });
    }
    return [...best.values()].sort((a, b) => a.metres - b.metres);
  }

  has(p: LatLon, within: number): boolean {
    return !this.#around(p, within).next().done;
  }

  /** A stretch that lies in several squares can come several times. */
  *#around(p: LatLon, within: number): Generator<{ line: T; segment: number; part: number; metres: number }> {
    const [x, y] = this.#flat(p);
    for (const cell of cellsIn(x - within, y - within, x + within, y + within)) {
      for (const { line, segment, ax, ay, dx, dy } of this.#cells.get(cell) ?? []) {
        const { part, metres } = nearestToOrigin(ax - x, ay - y, dx, dy);
        if (metres <= within) yield { line, segment, part, metres };
      }
    }
  }

  #flat(p: LatLon): [x: number, y: number] {
    return [(p.lon - this.#origin.lon) * this.#scale.lon, (p.lat - this.#origin.lat) * this.#scale.lat];
  }

  *#stretches(line: T): Generator<Stretch<T>> {
    for (let i = 1; i < line.pts.length; i++) {
      const [ax, ay] = this.#flat(line.pts[i - 1]);
      const [bx, by] = this.#flat(line.pts[i]);
      yield { line, segment: i - 1, ax, ay, dx: bx - ax, dy: by - ay };
    }
  }
}

const cellsOf = ({ ax, ay, dx, dy }: Stretch<unknown>): Generator<number> =>
  cellsIn(ax + Math.min(0, dx), ay + Math.min(0, dy), ax + Math.max(0, dx), ay + Math.max(0, dy));

function* cellsIn(west: number, south: number, east: number, north: number): Generator<number> {
  for (let y = Math.floor(south / CELL); y <= Math.floor(north / CELL); y++) {
    for (let x = Math.floor(west / CELL); x <= Math.floor(east / CELL); x++) yield y * 1_000_000 + x;
  }
}
