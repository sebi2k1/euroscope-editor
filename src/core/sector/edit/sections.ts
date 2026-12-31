import type { Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import { shiftAt, type Shift } from '../offset.ts';

export const isEmptyLine = (doc: LineDoc, id: LineId | undefined): boolean => id !== undefined && doc.text(id).trim() === '';

/** Where new lines go at the end of a section: before the empty lines that it ends with, but not before its header. */
export function endOfSection(doc: LineDoc, section: number): number {
  const { ids } = doc.sections[section];
  const last = ids.findLastIndex((id) => !isEmptyLine(doc, id));
  return Math.max(last + 1, Math.min(1, ids.length));
}

/** Adds lines at the end of the last section of this name, which is made if there is none. Their coordinates need the shift. */
export function appendTo(tx: Tx, doc: LineDoc, name: string, linesWith: (shift: Shift) => string[]): LineId[] {
  const known = doc.sections.findLastIndex((s) => s.name === name);
  const section = known >= 0 ? known : tx.addSection(doc, name);
  const at = endOfSection(doc, section);
  return tx.insertAt(doc, section, at, linesWith(shiftAt(doc, doc.sections[section].ids[at - 1])));
}

/** The lines right before and after a run of lines, as far as they are in the same section. */
export function around(doc: LineDoc, run: readonly LineId[]): { before: LineId | undefined; after: LineId | undefined } {
  const { ids } = doc.sections[doc.sectionOf(run[0])];
  const start = doc.indexInSection(run[0]);
  return { before: ids[start - 1], after: ids[start + run.length] };
}
