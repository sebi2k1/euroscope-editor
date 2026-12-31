import { EditError, type Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';

/** New values for fields of a line, by their number. */
export type FieldValues = readonly (readonly [index: number, value: string])[];

export function setFields(tx: Tx, doc: LineDoc, id: LineId, values: FieldValues): void {
  const f = doc.text(id).split(':');
  for (const [i, value] of values) {
    while (f.length <= i) f.push('');
    f[i] = value;
  }
  tx.set(doc, id, f.join(':'));
}

/** What people may type. Each function returns the value as it goes into the file, or throws a message for the person. */

export function plain(value: string, what: string): string {
  const v = value.trim();
  if (/[:\r\n]/.test(v)) throw new EditError(`${what} can’t contain a colon.`);
  return v;
}

export function word(value: string, what: string): string {
  const v = plain(value, what).toUpperCase();
  if (/\s/.test(v)) throw new EditError(`${what} is one word.`);
  return v;
}

export function filledWord(value: string, what: string): string {
  const v = word(value, what);
  if (v === '') throw new EditError(`${what} can’t be empty.`);
  return v;
}

export function whole(value: string | number, what: string): string {
  const v = String(value).trim();
  if (!/^\d+$/.test(v)) throw new EditError(`${what} is a whole number.`);
  return v;
}
