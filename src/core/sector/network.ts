import { isSamePlace, placeKey, type LatLon } from '../geo/coords.ts';
import type { Exit, Piece, Taxi, Vertex } from './ese.ts';

/**
 * The ground network as a graph. EuroScope joins pieces where their end points meet, so a junction here is a place where
 * two or more ends have the same coordinate. How far apart two ends may be before EuroScope stops joining them isn't
 * documented, so this only counts identical coordinates.
 */
export interface Network {
  taxis: Taxi[];
  exits: Exit[];
  junctions: Map<string, Junction>;
  /** Pieces that are connected with each other, the largest group first. Those with fewer than two points are in none. */
  islands: Taxi[][];
  /** The number of the island that a piece is in. */
  island: Map<Taxi, number>;
}

export interface Junction extends LatLon {
  key: string;
  ends: End[];
}

export interface End {
  piece: Taxi;
  side: Side;
}

/** 0 for the first coordinate of a piece, 1 for the last. */
export type Side = 0 | 1;
const SIDES = [0, 1] as const;

export const firstOf = (piece: Piece): Vertex => piece.pts[0];
export const lastOf = (piece: Piece): Vertex => piece.pts[piece.pts.length - 1];
export const endOf = (piece: Piece, side: Side): Vertex => (side === 0 ? firstOf(piece) : lastOf(piece));

/** The ends at which two pieces meet, or null if they don't. */
export function jointOf(a: Taxi, b: Taxi): [Side, Side] | null {
  if (a.pts.length < 2 || b.pts.length < 2) return null;
  const pairs = ([1, 0] as const).flatMap((i) => SIDES.map((j): [Side, Side] => [i, j]));
  return pairs.find(([i, j]) => isSamePlace(endOf(a, i), endOf(b, j))) ?? null;
}

export function buildNetwork(pieces: readonly Piece[]): Network {
  const taxis = pieces.filter((p) => p.kind === 'taxi');
  const usable = taxis.filter((t) => t.pts.length >= 2);
  const junctions = junctionsOf(usable);
  const islands = islandsOf(usable, junctions);
  const island = new Map(islands.flatMap((members, i) => members.map((piece) => [piece, i] as const)));
  return { taxis, exits: pieces.filter((p) => p.kind === 'exit'), junctions, islands, island };
}

function junctionsOf(taxis: readonly Taxi[]): Map<string, Junction> {
  const junctions = new Map<string, Junction>();
  for (const end of taxis.flatMap((piece) => SIDES.map((side) => ({ piece, side })))) {
    const { lat, lon } = endOf(end.piece, end.side);
    const key = placeKey({ lat, lon });
    if (!junctions.has(key)) junctions.set(key, { key, lat, lon, ends: [] });
    junctions.get(key)!.ends.push(end);
  }
  return junctions;
}

function islandsOf(taxis: readonly Taxi[], junctions: ReadonlyMap<string, Junction>): Taxi[][] {
  const seen = new Set<Taxi>();
  const islands: Taxi[][] = [];
  for (const start of taxis) {
    if (seen.has(start)) continue;
    // The set grows while it is walked through.
    const island = new Set([start]);
    for (const piece of island) {
      for (const side of SIDES) for (const end of junctions.get(placeKey(endOf(piece, side)))!.ends) island.add(end.piece);
      seen.add(piece);
    }
    islands.push([...island]);
  }
  return islands.sort((a, b) => b.length - a.length);
}

/** The pieces that begin or end at a place. */
export function piecesAt({ junctions, exits }: Network, at: LatLon): Piece[] {
  const taxis = junctions.get(placeKey(at))?.ends.map((end) => end.piece) ?? [];
  return [...new Set<Piece>([...taxis, ...exits.filter((exit) => exit.pts.length > 0 && SIDES.some((side) => isSamePlace(endOf(exit, side), at)))])];
}
