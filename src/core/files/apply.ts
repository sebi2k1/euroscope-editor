import { startsBlock } from './diff.ts';
import type { Tx } from './history.ts';
import type { LineDoc, LineId } from './linedoc.ts';
import type { FilePatch, PatchHunk, PatchRow } from './patch.ts';

/** Changes from a patch file, put into a file that may be newer than the one they were made on. */

export type Outcome = 'applied' | 'already there' | 'not found' | 'ambiguous';

export interface HunkResult {
  hunk: PatchHunk;
  outcome: Outcome;
  /** Where the change went, for showing it. */
  line?: LineId;
}

/** A change with all of its neighbouring lines, or with some of them. */
interface Excerpt {
  rows: readonly PatchRow[];
  /** Where its first line stands if nothing has moved. */
  expected: number;
}

/** An excerpt and all places where its old lines stand. */
interface Match extends Excerpt {
  result: HunkResult;
  found: readonly number[];
}

/**
 * A change is only applied where its old lines are found word for word. If other lines nearby have changed, fewer
 * neighbouring lines are compared, but never none. If a change fits in several places, it goes where the changes around it
 * say that it should be, and is left out if none of the places is exactly there.
 */
export function applyPatch(tx: Tx, doc: LineDoc, patch: FilePatch): HunkResult[] {
  const order = doc.order();
  const lines = new Lookup(order.map((id) => doc.text(id)));
  const matches = patch.hunks.map((hunk) => matchOf(hunk, lines, order));
  const certain = matches.filter((m) => m.found.length === 1);
  writeAll(tx, doc, order, matches.flatMap((match) => placementsOf(match, placeOf(match, certain))));
  return matches.map((m) => m.result);
}

class Lookup {
  #texts: readonly string[];
  #places: Map<string, number[]>;

  constructor(texts: readonly string[]) {
    this.#texts = texts;
    this.#places = Map.groupBy(texts.keys(), (i) => texts[i]);
  }

  /** Every place where these lines follow each other. */
  find(wanted: readonly string[]): number[] {
    if (wanted.length === 0) return [];
    const howOften = (text: string) => this.#places.get(text)?.length ?? 0;
    const rarest = wanted.reduce((best, text, i) => (howOften(text) < howOften(wanted[best]) ? i : best), 0);
    const starts = (this.#places.get(wanted[rarest]) ?? []).map((at) => at - rarest);
    return starts.filter((at) => at >= 0 && wanted.every((text, i) => this.#texts[at + i] === text));
  }
}

const isText = (row: { text: string }): boolean => row.text.trim() !== '';
const firstChange = (rows: readonly PatchRow[]): number => rows.findIndex((r) => r.kind !== ' ');
const contextBelow = (rows: readonly PatchRow[]): number => rows.length - 1 - rows.findLastIndex((r) => r.kind !== ' ');

const hasNeighbour = (rows: readonly PatchRow[]): boolean => rows.some((r) => r.kind === ' ' && isText(r));

/**
 * The change with all of its neighbouring lines, then with fewer. One has to be left, because the same coordinate stands in
 * the file for every piece that ends there.
 */
function excerptsOf({ rows, oldStart }: PatchHunk): Excerpt[] {
  const first = firstChange(rows);
  const below = contextBelow(rows);
  // What stands above the first line of a block belongs to another one.
  const above = rows[first].kind === '-' && startsBlock(rows[first].text) ? 0 : first;
  const nearer = Array.from({ length: Math.max(above, below) }, (_, fewer) => {
    const skipped = first - Math.max(0, above - fewer);
    return { rows: rows.slice(skipped, rows.length - Math.min(fewer, below)), expected: oldStart - 1 + skipped };
  });
  return [{ rows, expected: oldStart - 1 }, ...nearer.filter((excerpt) => hasNeighbour(excerpt.rows))];
}

function matchOf(hunk: PatchHunk, lines: Lookup, order: readonly LineId[]): Match {
  const excerpts = excerptsOf(hunk);
  for (const excerpt of excerpts) {
    const found = placesOf(excerpt, before(excerpt.rows), lines);
    const done = alreadyThere(excerpt, lines, found, excerpt === excerpts[0]);
    if (done !== undefined) return { ...excerpt, found: [], result: { hunk, outcome: 'already there', line: order[done + firstChange(excerpt.rows)] } };
    if (found.length > 0) return { ...excerpt, found, result: { hunk, outcome: found.length > 1 ? 'ambiguous' : 'not found' } };
  }
  return { ...excerpts[0], found: [], result: { hunk, outcome: 'not found' } };
}

const placesOf = ({ rows, expected }: Excerpt, wanted: readonly string[], lines: Lookup): number[] =>
  lines.find(wanted).filter((at) => hasNeighbour(rows) || at === expected);

/** The lines to look for, or none if there is no text among them by which to recognise the place. */
function before(rows: readonly PatchRow[]): string[] {
  const old = rows.filter((r) => r.kind !== '+');
  return old.some(isText) ? old.map((r) => r.text) : [];
}

/** The place where the file looks as if this change had been made already. */
function alreadyThere(excerpt: Excerpt, lines: Lookup, found: readonly number[], isWhole: boolean): number | undefined {
  const after = excerpt.rows.filter((r) => r.kind !== '-');
  const adds = after.some((r) => r.kind === '+');
  // Removed lines leave nothing to find, so that they are gone only counts with all of their neighbours in place.
  const isGone = isWhole && found.length === 0 && after.filter(isText).length > 1;
  if (!adds && !isGone) return undefined;
  const places = placesOf(excerpt, after.map((r) => r.text), lines);
  return found.every((at) => places.includes(at)) ? places[0] : undefined;
}

/** Of several places, a change goes to the one that has moved as far as the nearest change that has a single one. */
function placeOf({ result, expected, found }: Match, certain: readonly Match[]): number | undefined {
  if (found.length < 2) return found[0];
  const away = (m: Match) => Math.abs(m.result.hunk.oldStart - result.hunk.oldStart);
  const [nearest] = certain.toSorted((a, b) => away(a) - away(b));
  const at = expected + (nearest ? nearest.found[0] - nearest.expected : 0);
  return found.includes(at) ? at : undefined;
}

/** What is written where. The old lines from `from` on give way, and `to` is the first below them that stays. */
interface Placement {
  match: Match;
  at: number;
  from: number;
  to: number;
}

function placementsOf(match: Match, at: number | undefined): Placement[] {
  if (at === undefined) return [];
  const old = match.rows.filter((r) => r.kind !== '+').length;
  return [{ match, at, from: at + firstChange(match.rows), to: at + old - contextBelow(match.rows) }];
}

/** From the end of the file, so that the places above stay right. Changes that land on the same lines can't both be right. */
function writeAll(tx: Tx, doc: LineDoc, order: readonly LineId[], placements: readonly Placement[]): void {
  const isAlone = (p: Placement) => placements.every((other) => other === p || other.to <= p.from || p.to <= other.from);
  for (const { match, at } of placements.filter(isAlone).toSorted((a, b) => a.from - b.from).toReversed()) {
    match.result.line = write(tx, doc, order, at, match.rows);
    match.result.outcome = 'applied';
  }
}

function write(tx: Tx, doc: LineDoc, order: readonly LineId[], at: number, rows: readonly PatchRow[]): LineId | undefined {
  // Files can mix line endings. If those around fit the patch, its new lines keep theirs as well.
  const old = rows.filter((r) => r.kind !== '+');
  const keepsNewlines = old.every((r, i) => r.newline !== undefined && r.newline === doc.newlineOf(order[at + i]));
  let first: LineId | undefined;
  let next = at;
  for (let i = 0; i < rows.length; ) {
    if (rows[i].kind === ' ') {
      i++;
      next++;
      continue;
    }
    const end = rows.findIndex((r, n) => n > i && r.kind === ' ');
    const changed = rows.slice(i, end < 0 ? undefined : end);
    const [gone, come] = [changed.filter((r) => r.kind === '-'), changed.filter((r) => r.kind === '+')];
    const lines = keepsNewlines ? come : come.map(({ text }) => ({ text }));
    const isKept = (n: number) => !keepsNewlines || gone[n].newline === come[n].newline;
    const written = replaceLines(tx, doc, order.slice(next, next + gone.length), order[next - 1], lines, isKept);
    first ??= written ?? order[next + gone.length] ?? order[next - 1];
    next += gone.length;
    i += changed.length;
  }
  return first;
}

/**
 * Puts new lines in the place of old ones, which stand after line `above`. Replaced lines stay the same line as far as
 * they go, so that they keep the encoding and line ending that they have in this file.
 */
export function replaceLines(
  tx: Tx,
  doc: LineDoc,
  old: readonly LineId[],
  above: LineId | undefined,
  lines: readonly { text: string; newline?: string }[],
  isKept: (n: number) => boolean = () => true,
): LineId | undefined {
  let kept = 0;
  for (; kept < Math.min(old.length, lines.length) && isKept(kept); kept++) tx.set(doc, old[kept], lines[kept].text);
  if (old.length > kept) tx.remove(doc, old.slice(kept));
  if (lines.length === kept) return kept > 0 ? old[0] : undefined;
  const texts = lines.slice(kept).map((l) => l.text);
  const newlines = lines.slice(kept).map((l) => l.newline ?? '');
  const after = kept > 0 ? old[kept - 1] : above;
  const added = after === undefined ? tx.insertAt(doc, 0, 0, texts, newlines) : tx.insertAfter(doc, after, texts, newlines);
  return kept > 0 ? old[0] : added[0];
}
