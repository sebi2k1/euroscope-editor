import type { LineDoc, LineId } from './linedoc.ts';

/** What has changed in a file since it was opened, as the hunks of a unified diff. */

export type Kind = ' ' | '-' | '+';

export interface Row {
  kind: Kind;
  id: LineId;
}

export interface Hunk {
  /** Line numbers before and after, counted from 1. */
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  /** The block that the change is in, for example `TAXI:B/G4:15:3`. */
  heading: string;
  rows: Row[];
}

/** The old lines `from` to `to` have given way to the new lines `at` to `until`. The ends don't belong to it. */
export interface Difference {
  from: number;
  to: number;
  at: number;
  until: number;
}

const CONTEXT = 3;

export function diff(doc: LineDoc): Hunk[] {
  const now = doc.order();
  return closeTogether(differences(doc, now)).map((group) => hunkOf(doc, now, group));
}

function differences(doc: LineDoc, now: readonly LineId[]): Difference[] {
  const inPlace = keptInPlace(doc, now);
  const isUnchanged = (id: LineId, i: number) => {
    // An open last line that gains a line ending changes without its text changing.
    const keepsItsBytes = () => doc.bytes(id, i === now.length - 1).length === doc.originalBytes(id).length;
    return inPlace.has(id) && !doc.isEdited(id) && keepsItsBytes();
  };
  const found: Difference[] = [];
  let [from, at] = [0, 0];
  const close = (to: number, until: number) => {
    if (to === from && until === at) return;
    const difference = withoutSameEnds(doc, now, { from, to, at, until });
    if (difference.to > difference.from || difference.until > difference.at) found.push(difference);
  };
  for (const [i, id] of now.entries()) {
    if (!isUnchanged(id, i)) continue;
    close(id, i);
    [from, at] = [id + 1, i + 1];
  }
  close(doc.originalCount, now.length);
  return found;
}

/** The original lines that still follow each other in their old order. The others were moved. */
function keptInPlace(doc: LineDoc, now: readonly LineId[]): Set<LineId> {
  const originals = now.filter((id) => doc.isOriginal(id));
  const isSorted = originals.every((id, i) => i === 0 || id > originals[i - 1]);
  return new Set(isSorted ? originals : longestIncreasing(originals).map((i) => originals[i]));
}

/** Positions of the longest run of growing numbers, which need not be next to each other. */
export function longestIncreasing(values: readonly number[]): number[] {
  const lastOfLength: number[] = [];
  const previous = new Int32Array(values.length).fill(-1);
  for (const [i, value] of values.entries()) {
    const length = firstWhere(lastOfLength.length, (n) => values[lastOfLength[n]] >= value);
    if (length > 0) previous[i] = lastOfLength[length - 1];
    lastOfLength[length] = i;
  }
  const run: number[] = [];
  for (let i = lastOfLength.at(-1) ?? -1; i >= 0; i = previous[i]) run.push(i);
  return run.reverse();
}

/** Binary search for the first number below `count` that meets a condition which all after it meet too. */
function firstWhere(count: number, isMet: (n: number) => boolean): number {
  let [low, high] = [0, count];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (isMet(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** A new line can say the same as the one that it replaces, such as an empty line that was removed and added again. */
function withoutSameEnds(doc: LineDoc, now: readonly LineId[], { from, to, at, until }: Difference): Difference {
  const isSame = (old: number, i: number) => {
    const [a, b] = [doc.originalBytes(old), doc.bytes(now[i], i === now.length - 1)];
    return a.length === b.length && a.every((byte, n) => byte === b[n]);
  };
  while (from < to && at < until && isSame(from, at)) (from++, at++);
  while (from < to && at < until && isSame(to - 1, until - 1)) (to--, until--);
  return { from, to, at, until };
}

function closeTogether(all: readonly Difference[]): Difference[][] {
  const groups: Difference[][] = [];
  for (const [i, difference] of all.entries()) {
    if (i > 0 && difference.from - all[i - 1].to < 2 * CONTEXT) groups[groups.length - 1].push(difference);
    else groups.push([difference]);
  }
  return groups;
}

function hunkOf(doc: LineDoc, now: readonly LineId[], group: readonly Difference[]): Hunk {
  const [first] = group;
  const above = Math.min(CONTEXT, first.from);
  const rows: Row[] = [];
  let next = first.from - above;
  const keepUntil = (end: number) => {
    while (next < end) rows.push({ kind: ' ', id: next++ });
  };
  for (const { from, to, at, until } of group) {
    keepUntil(from);
    while (next < to) rows.push({ kind: '-', id: next++ });
    for (const id of now.slice(at, until)) rows.push({ kind: '+', id });
  }
  keepUntil(Math.min(next + CONTEXT, doc.originalCount));

  const oldCount = rows.filter((r) => r.kind !== '+').length;
  const newCount = rows.filter((r) => r.kind !== '-').length;
  return {
    oldStart: firstLine(first.from - above, oldCount),
    oldCount,
    newStart: firstLine(first.at - above, newCount),
    newCount,
    heading: headingOf(doc, now, first),
    rows,
  };
}

/** A side without lines is given by the line before it. */
const firstLine = (index: number, count: number): number => (count === 0 ? index : index + 1);

/** `TAXI:`, `EXIT:`, `REGIONNAME`, a section header, or a named line such as `EDZZ Markings N055...`. */
const BLOCK_START = /^\s*(?:(?:TAXI|EXIT)\s*:|REGIONNAME\b|\[|(?![NS]\d)[^\s;"][^;]*?\s[NS]\d{1,3}\.\d)/i;
const FAR_ABOVE = 3000;

export const startsBlock = (text: string): boolean => BLOCK_START.test(text);

function headingOf(doc: LineDoc, now: readonly LineId[], { from, to, at }: Difference): string {
  const changed = to > from ? doc.originalText(from) : doc.text(now[at]);
  if (startsBlock(changed)) return changed.trim();
  for (let i = at - 1; i >= Math.max(0, at - FAR_ABOVE); i--) {
    const text = doc.text(now[i]);
    if (startsBlock(text)) return text.trim();
  }
  return '';
}
