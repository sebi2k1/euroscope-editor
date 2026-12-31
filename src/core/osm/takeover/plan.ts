import { distance, isSamePlace, nearestOnSegment, snap, type LatLon } from '../../geo/coords.ts';
import { Lines, type Near } from '../../geo/lines.ts';
import { along } from '../../geo/path.ts';
import type { TaxiValues } from '../../sector/edit.ts';
import { isForVehicles, type Taxi } from '../../sector/ese.ts';
import type { Network } from '../../sector/network.ts';

/** A piece of the network as it will be: one of the file, a part of one, or a new one. */
export interface Part extends TaxiValues {
  pts: LatLon[];
  /** The piece of the file it is, or is a part of. */
  of?: Taxi;
  /** Nothing can be joined to an exit but at its end. */
  isExit?: boolean;
  /** The number of the stand it leads to. */
  stand?: string;
  /** It ends at a new holding point, for low visibility or not. */
  holding?: 'near' | 'far';
  /** Its points are in the opposite order now. */
  turned?: boolean;
  /** It has another course now. */
  moved?: boolean;
}

/** A place this close to one that is there already is the same, in metres. */
export const SAME_POINT = 5;

type Course = { pts: readonly LatLon[] };

export const isLane = (part: Part): boolean => part.stand === undefined && !part.isExit;

export const endOf = ({ pts }: Course): LatLon => pts[pts.length - 1];

export const hasEnd = (line: Course, at: LatLon): boolean => isSamePlace(line.pts[0], at) || isSamePlace(endOf(line), at);

/** The number of the stretch of a line that is nearest to a place. */
export function stretchAt(pts: readonly LatLon[], at: LatLon): number {
  const metres = pts.slice(1).map((b, i) => nearestOnSegment(at, pts[i], b).metres);
  return metres.indexOf(Math.min(...metres));
}

/** The ground network of an airport as it will be. */
export class Plan {
  /** What becomes of each piece of the file, in its order. */
  readonly parts: ReadonlyMap<Taxi, Part[]>;
  readonly fresh: Part[] = [];
  /** Parts of the file's pieces that get a new end point name or course. */
  readonly changed = new Set<Part>();
  /** All that aircraft can taxi on. */
  readonly #lines: Lines<Part>;

  constructor(net: Network, at: LatLon, standOf: (piece: Taxi) => string | undefined) {
    const taxis = net.taxis.filter((piece) => piece.pts.length > 1);
    this.parts = new Map(taxis.map((of) => [of, [{ name: of.name, speed: of.speed, flag: of.flag, end: of.end, pts: of.pts, of, stand: standOf(of) }]]));
    const exits = net.exits.map((exit): Part => ({ name: exit.name, speed: '', flag: null, end: '', pts: exit.pts, isExit: true }));
    this.#lines = new Lines<Part>(at, [...this.all().filter((part) => !isForVehicles(part)), ...exits]);
  }

  all(): Part[] {
    return [...[...this.parts.values()].flat(), ...this.fresh];
  }

  near(p: LatLon, within: number): Near<Part>[] {
    return this.#lines.near(p, within);
  }

  /** The parts that have an end there. */
  endingAt(at: LatLon): Part[] {
    return this.near(at, 0.1).map(({ line }) => line).filter((part) => !part.isExit && hasEnd(part, at));
  }

  /** The parts that share an end with this one. */
  meeting(part: Part): Part[] {
    return [part.pts[0], endOf(part)].flatMap((p) => this.endingAt(p)).filter((other) => other !== part);
  }

  /** The place where something new joins the network. */
  joint(p: LatLon, within: number, isWanted: (part: Part) => boolean): LatLon | null {
    const near = this.near(p, within).filter(({ line }) => isWanted(line));
    const first = near.find(({ line }) => !line.isExit);
    if (first) return snap(pointNear(first.at, near.map(({ line }) => line).filter((line) => !line.isExit)));
    return near.map(({ line }) => endOf(line)).find((end) => distance(end, p) <= within) ?? null;
  }

  /** Splits what passes through a place, so that something can be joined to it. */
  cut(at: LatLon): void {
    for (const { line } of this.near(at, 0.1)) if (!line.isExit && !hasEnd(line, at)) this.#split(line, at);
  }

  /** Adds a new part, joined where it begins and where it ends. Returns false if all of it is there already. */
  add(part: Part): boolean {
    const own = { ...part, pts: tidied(part.pts) };
    const isThere = own.pts.length < 2 || (isLane(own) && [...along(own.pts)].every(({ at }) => this.#lines.has(at, 1)));
    if (isThere) return false;
    this.cut(own.pts[0]);
    if (isLane(own)) this.cut(endOf(own));
    this.fresh.push(own);
    this.#lines.add(own);
    return true;
  }

  change(part: Part, values: Partial<Part>): void {
    this.#lines.delete(part);
    Object.assign(part, values);
    this.#lines.add(part);
    if (part.of) this.changed.add(part);
  }

  #split(part: Part, at: LatLon): void {
    const stretch = stretchAt(part.pts, at);
    const others = (pts: LatLon[]) => pts.filter((p) => !isSamePlace(p, at));
    const before: Part = { ...part, pts: [...others(part.pts.slice(0, stretch + 1)), at], end: '', stand: undefined, holding: undefined };
    const after: Part = { ...part, pts: [at, ...others(part.pts.slice(stretch + 1))] };
    this.#lines.delete(part);
    this.#lines.add(before);
    this.#lines.add(after);
    // They are kept in the order of the file.
    const list = part.of ? this.parts.get(part.of)! : this.fresh;
    list.splice(list.indexOf(part), 1, ...(part.turned ? [after, before] : [before, after]));
    if (this.changed.delete(part)) this.changed.add(after);
  }
}

/** A point of a line close to a place, or else that place. An end is better than a point in between, because nothing has to be split. */
function pointNear(at: LatLon, lines: readonly Part[]): LatLon {
  let [nearest, least] = [at, SAME_POINT];
  for (const { pts } of lines) {
    pts.forEach((p, i) => {
      const metres = distance(p, at) * (i === 0 || i === pts.length - 1 ? 0.7 : 1);
      if (metres < least) [nearest, least] = [p, metres];
    });
  }
  return nearest;
}

/** As it will be in the file. A tiny first or last stretch comes from a point that was moved onto the network. */
function tidied(line: readonly LatLon[]): LatLon[] {
  const pts = line.map(snap);
  if (pts.length > 2 && distance(pts[0], pts[1]) < 1) pts.splice(1, 1);
  if (pts.length > 2 && distance(pts[pts.length - 2], pts[pts.length - 1]) < 1) pts.splice(-2, 1);
  return pts.filter((p, i) => i === 0 || !isSamePlace(p, pts[i - 1]));
}
