import type { LatLon } from '../geo/coords.ts';
import { byName } from '../lists.ts';
import type { Taxi } from '../sector/ese.ts';
import type { Network } from '../sector/network.ts';
import type { Runway } from '../sector/sct.ts';
import type { OsmItem, OsmKind } from './items.ts';
import type { StandNames } from './stand-names.ts';

/** Something that OpenStreetMap and the ground network of an airport have differently. */
export interface Difference {
  /** Only in OpenStreetMap, only in the network, in both but elsewhere, or there under another name. */
  kind: 'missing' | 'extra' | 'moved' | 'renamed';
  what: 'taxiway' | 'stand' | 'holding';
  name: string;
  /** What OpenStreetMap calls each of the pieces, if they are `renamed`. */
  names?: Map<Taxi, string>;
  /** How long it is, or how far away. */
  metres?: number;
  /** Where it is, as lines and single points. */
  paths: LatLon[][];
  items: OsmItem[];
  pieces: Taxi[];
}

/** An airport as both have it. */
export interface Comparison {
  net: Network;
  runways: readonly Runway[];
  at: LatLon;
  stands: StandNames;
  /** The objects of OpenStreetMap of these kinds. */
  of: (...kinds: OsmKind[]) => OsmItem[];
}

const RANK = { taxiway: 0, stand: 1, holding: 2 };

/** Taxiways first, those without a name last, and long ones before short ones. */
export const inListOrder = (a: Difference, b: Difference): number =>
  RANK[a.what] - RANK[b.what] || Number(a.name === '') - Number(b.name === '') || byName(a.name, b.name) || (b.metres ?? 0) - (a.metres ?? 0);

/** Makes one difference of those that have the same key, because they are one thing to look at. */
export function together(found: readonly Difference[], keyOf: (d: Difference) => string, summary: (same: Difference[]) => Pick<Difference, 'name' | 'metres'>): Difference[] {
  return [...Map.groupBy(found, keyOf).values()].map((same) => ({
    ...same[0],
    ...summary(same),
    names: new Map(same.flatMap((d) => [...(d.names ?? [])])),
    paths: same.flatMap((d) => d.paths),
    items: [...new Set(same.flatMap((d) => d.items))],
    pieces: same.flatMap((d) => d.pieces),
  }));
}

export const sum = (numbers: readonly number[]): number => numbers.reduce((a, b) => a + b, 0);
