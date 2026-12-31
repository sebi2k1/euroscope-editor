import { isIn } from '../geo/area.ts';
import type { OsmItem } from './items.ts';
import type { OsmFileData } from './objects.ts';

export interface OsmData {
  items: OsmItem[];
  /** The day the newest of the data is from. */
  date: string | null;
}

/**
 * What several files have of one place. They can hold different parts of an airport. Of an object that is in more than
 * one, the newest counts, and what only an older one has of the area of a newer one is gone since.
 */
export function mergeOsm(files: readonly (OsmFileData & { time: string })[]): OsmData {
  const items = new Map<string, OsmItem>();
  const newer: ((item: OsmItem) => boolean)[] = [];
  const sorted = newestFirst(files);
  for (const file of sorted) {
    for (const item of file.items) if (!items.has(item.id) && !newer.some((hasAllAround) => hasAllAround(item))) items.set(item.id, item);
    newer.push(allAroundIn(file));
  }
  return { items: [...items.values()], date: sorted[0]?.time.slice(0, 10) ?? null };
}

/** Of two from the same moment, the one that was opened later comes first. */
const newestFirst = <T extends { time: string }>(files: readonly T[]): T[] => files.toReversed().sort((a, b) => Number(a.time < b.time) - Number(a.time > b.time));

/** Tells whether a file would have an object if it still existed. Some files have only one kind of things. */
function allAroundIn({ items, areas }: OsmFileData): (item: OsmItem) => boolean {
  const kinds = new Set(items.map((item) => item.kind));
  // Outlines of several ways can be cut off at the edge of a file.
  return ({ id, kind, pts }) => !id.startsWith('relation/') && kinds.has(kind) && areas.some((area) => pts.some((p) => isIn(area, p)));
}
