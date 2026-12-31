import { placeKey } from '../geo/coords.ts';
import { addTo } from '../lists.ts';
import type { Segment } from './sct.ts';

/** The lines that hang together with one of them and have its group and colour. */
export function chainOf(start: Segment, all: readonly Segment[]): Segment[] {
  const alike = all.filter((s) => s.group === start.group && s.color === start.color);
  const ending = new Map<string, Segment[]>();
  for (const segment of alike) for (const end of [segment.a, segment.b]) addTo(ending, placeKey(end), segment);
  // The set grows while it is walked through.
  const chain = new Set([start]);
  for (const { a, b } of chain) for (const end of [a, b]) for (const next of ending.get(placeKey(end)) ?? []) chain.add(next);
  return alike.filter((s) => chain.has(s));
}
