import type { LineDoc, LineId, Section } from '../files/linedoc.ts';
import { splitComment } from './fields.ts';
import { isOffset, parseOffset, type Shift } from './offset.ts';

/** A line that doesn't follow the format. */
export interface BadLine {
  line: LineId;
  why: string;
  /** True if the app could still use the line, so nothing is missing on the map. */
  used?: boolean;
}

/** What a parser makes of a section. */
export interface Parsed<T> {
  items: T[];
  bad: BadLine[];
}

export type Parser<T> = (doc: LineDoc, section: Section, start?: Shift) => Parsed<T>;

export interface DataLine {
  id: LineId;
  /** Without its comment. */
  data: string;
  /** What OFFSET lines add to its coordinates. */
  shift: Shift;
}

/** The lines of a section that hold data. `start` is the shift that counts at its beginning. */
export function* dataLines(doc: LineDoc, section: Section, start: Shift, bad: BadLine[]): Generator<DataLine> {
  let shift = start;
  for (const id of section.ids.slice(1)) {
    const { data } = splitComment(doc.text(id));
    if (data.trim() === '') continue;
    if (!isOffset(data)) {
      yield { id, data, shift };
      continue;
    }
    const next = parseOffset(data);
    if (next) shift = next;
    else bad.push({ line: id, why: 'This OFFSET line can’t be read.' });
  }
}
