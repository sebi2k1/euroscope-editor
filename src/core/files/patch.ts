import { concat } from './bytes.ts';
import { diff, type Hunk, type Kind } from './diff.ts';
import { LineDoc, type LineId } from './linedoc.ts';

/**
 * Changes as a patch file: a unified diff, which `git apply` and `patch` read too, so that it stays usable without this
 * app. Lines go in byte for byte, so the patch has the encoding of the file it is for.
 */

export interface PatchRow {
  kind: Kind;
  text: string;
  /** The line ending in the patch, which is the one of the file that it was made from. */
  newline?: string;
}

export interface PatchHunk {
  oldStart: number;
  heading: string;
  rows: PatchRow[];
}

export interface FilePatch {
  /** The path as the patch gives it, and the file name alone. */
  path: string;
  name: string;
  hunks: PatchHunk[];
}

const ascii = new TextEncoder();
const LF = 10;
const NO_NEWLINE = '\\ No newline at end of file';

/** The changes to a file, or null if there are none. */
export function toPatch(doc: LineDoc, hunks = diff(doc)): Uint8Array<ArrayBuffer> | null {
  if (hunks.length === 0) return null;
  // Tools end a file name at a tab, which keeps names with spaces whole.
  const names = ascii.encode(`--- a/${doc.name}\t\n+++ b/${doc.name}\t\n`);
  const last = doc.order().at(-1);
  return concat([names, ...hunks.flatMap((hunk) => hunkBytes(doc, hunk, last))]);
}

function hunkBytes(doc: LineDoc, hunk: Hunk, last: LineId | undefined): Uint8Array[] {
  const { oldStart, oldCount, newStart, newCount, heading, rows } = hunk;
  const title = heading.replace(/[^\x20-\x7e]/g, '?').slice(0, 80);
  const parts: Uint8Array[] = [ascii.encode(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@${title && ` ${title}`}\n`)];
  for (const { kind, id } of rows) {
    const line = kind === '+' ? doc.bytes(id, id === last) : doc.originalBytes(id);
    parts.push(ascii.encode(kind), line);
    if (line[line.length - 1] !== LF) parts.push(ascii.encode(`\n${NO_NEWLINE}\n`));
  }
  return parts;
}

const FILE_NAME = /^\+\+\+ (?:b\/)?([^\t]*)/;
const HUNK_START = /^@@ -(\d+)(?:,(\d+))? \+\d+(?:,(\d+))? @@ ?(.*)/;

/** Reads a unified diff. Anything outside its hunks is ignored. */
export function parsePatch(bytes: Uint8Array): FilePatch[] {
  const doc = new LineDoc('patch', bytes);
  const files: FilePatch[] = [];
  for (let id = 0; id < doc.originalCount; id++) {
    const line = doc.text(id);
    const path = FILE_NAME.exec(line)?.[1].trim();
    if (path !== undefined) files.push({ path, name: path.split(/[\\/]/).pop()!, hunks: [] });
    const start = HUNK_START.exec(line);
    if (!start) continue;
    if (files.length === 0) files.push({ path: '', name: '', hunks: [] });
    const [, oldStart, oldCount = '1', newCount = '1', heading] = start;
    const { rows, end } = readRows(doc, id + 1, Number(oldCount), Number(newCount));
    if (rows.some((r) => r.kind !== ' ')) files[files.length - 1].hunks.push({ oldStart: Number(oldStart), heading: heading.trim(), rows });
    id = end - 1;
  }
  return files;
}

function readRows(doc: LineDoc, start: LineId, oldCount: number, newCount: number): { rows: PatchRow[]; end: LineId } {
  const rows: PatchRow[] = [];
  let id = start;
  for (; id < doc.originalCount; id++) {
    const line = doc.text(id);
    if (line.startsWith('\\')) {
      if (rows.length > 0) rows[rows.length - 1].newline = '';
      continue;
    }
    if (oldCount <= 0 && newCount <= 0) break;
    // Some mail programs strip the space of an empty line.
    const kind = line[0] ?? ' ';
    if (kind !== ' ' && kind !== '-' && kind !== '+') throw new Error(`Line ${id + 1} of the patch can’t be read.`);
    rows.push({ kind, text: line.slice(1), newline: doc.newlineOf(id) });
    if (kind !== '+') oldCount--;
    if (kind !== '-') newCount--;
  }
  return { rows, end: id };
}
