/** Adds to the list that a map has under a key. */
export function addTo<K, V>(lists: Map<K, V[]>, key: K, item: V): void {
  const list = lists.get(key);
  if (list) list.push(item);
  else lists.set(key, [item]);
}

const maps = new WeakMap<readonly object[], ReadonlyMap<unknown, object>>();

/** The items of a list by their ids. The answer is kept, so the list must never change. */
export function byId<T extends { id: unknown }>(items: readonly T[]): ReadonlyMap<T['id'], T> {
  let map = maps.get(items);
  if (!map) maps.set(items, (map = new Map(items.map((item) => [item.id, item]))));
  return map as ReadonlyMap<T['id'], T>;
}

/** The place of an item in a list. One that isn't there comes after all others. */
export const placeIn = <T>(list: readonly T[], item: T): number => (list.includes(item) ? list.indexOf(item) : list.length);

/** The one in the middle. Of an even number, the greater of the two. */
export const median = (values: readonly number[]): number | undefined => values.toSorted((a, b) => a - b)[values.length >> 1];

/** Those that pass, or all if none does. */
export function preferred<T>(list: readonly T[], test: (item: T) => boolean): readonly T[] {
  const some = list.filter(test);
  return some.length > 0 ? some : list;
}

/** Those that have the lowest number. */
export function lowest<T>(list: readonly T[], numberOf: (item: T) => number): readonly T[] {
  const numbers = list.map(numberOf);
  const least = Math.min(...numbers);
  return list.filter((_, i) => numbers[i] === least);
}

const collator = new Intl.Collator('en', { numeric: true });

/** Compares names like people do, with A2 before A10. */
export const byName = (a: string, b: string): number => collator.compare(a, b);

/** Each of the names once, in that order. */
export const inOrder = (names: Iterable<string>): string[] => [...new Set(names)].sort(byName);
