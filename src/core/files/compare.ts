import { replaceLines } from './apply.ts';
import { longestIncreasing, type Difference } from './diff.ts';
import type { Tx } from './history.ts';
import type { LineDoc } from './linedoc.ts';

/**
 * Turns `doc`, an untouched file, into the given text. Its patch then holds everything that was changed on any day, not
 * only since the file was opened. Returns the number of places that differ.
 */
export function rewriteAs(tx: Tx, doc: LineDoc, texts: readonly string[]): number {
  const order = doc.order();
  const places = differences(order.map((id) => doc.text(id)), texts);
  for (const { from, to, at, until } of places.toReversed()) {
    replaceLines(tx, doc, order.slice(from, to), order[from - 1], texts.slice(at, until).map((text) => ({ text })));
  }
  return places.length;
}

/**
 * Compares two texts line by line. Lines that occur once in both are taken as the same line and split the problem into
 * smaller ones, which keeps blocks together and is fast for files of any size.
 */
function differences(a: readonly string[], b: readonly string[]): Difference[] {
  const found: Difference[] = [];
  const open: Difference[] = [{ from: 0, to: a.length, at: 0, until: b.length }];
  for (let next = open.pop(); next; next = open.pop()) {
    const part = withoutSameEnds(a, b, next);
    if (part.from === part.to && part.at === part.until) continue;
    const same = sharedOnce(a, b, part);
    if (same.length === 0) found.push(part);
    else for (const smaller of between(part, same)) open.push(smaller);
  }
  return found.sort((x, y) => x.from - y.from || x.at - y.at);
}

function withoutSameEnds(a: readonly string[], b: readonly string[], { from, to, at, until }: Difference): Difference {
  while (from < to && at < until && a[from] === b[at]) (from++, at++);
  while (from < to && at < until && a[to - 1] === b[until - 1]) (to--, until--);
  return { from, to, at, until };
}

interface Pair {
  a: number;
  b: number;
}

/** Lines that occur exactly once on both sides, as many of them as follow each other in the same order. */
function sharedOnce(a: readonly string[], b: readonly string[], { from, to, at, until }: Difference): Pair[] {
  const [onceInA, onceInB] = [placesOfSingles(a, from, to), placesOfSingles(b, at, until)];
  const pairs = [...onceInA].flatMap(([line, place]) => (onceInB.has(line) ? [{ a: place, b: onceInB.get(line)! }] : []));
  return longestIncreasing(pairs.map((p) => p.b)).map((i) => pairs[i]);
}

function placesOfSingles(lines: readonly string[], from: number, to: number): Map<string, number> {
  const places = new Map<string, number>();
  const repeated = new Set<string>();
  for (let i = from; i < to; i++) {
    if (places.has(lines[i])) repeated.add(lines[i]);
    places.set(lines[i], i);
  }
  for (const line of repeated) places.delete(line);
  return places;
}

/** The parts before, between and after lines that are the same. */
function between({ from, to, at, until }: Difference, same: readonly Pair[]): Difference[] {
  const starts = [{ from, at }, ...same.map((p) => ({ from: p.a + 1, at: p.b + 1 }))];
  const ends = [...same.map((p) => ({ to: p.a, until: p.b })), { to, until }];
  return starts.map((start, i) => ({ ...start, ...ends[i] }));
}
