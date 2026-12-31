import type { LineDoc, LineId } from '../files/linedoc.ts';
import type { LatLon } from '../geo/coords.ts';
import { parseCoord } from '../geo/notation.ts';
import { colonFields } from './fields.ts';

/**
 * `OFFSET:0.01:0.02` shifts every coordinate after it, in .sct and .ese alike, until the next OFFSET.
 * `OFFSET:<lat>:<lon>:<lat>:<lon>` shifts by the difference between the two positions. `OFFSET:0:0` ends the shift.
 */
export type Shift = LatLon;

export const NO_SHIFT: Shift = { lat: 0, lon: 0 };

export const isOffset = (line: string): boolean => /^\s*OFFSET\s*:/i.test(line);

export function parseOffset(line: string): Shift | null {
  const values = colonFields(line).slice(1);
  const degrees = values.map((v, i) => parseCoord(v, i % 2 === 0 ? 'lat' : 'lon')).filter((v) => v !== null);
  if (degrees.length !== values.length) return null;
  const [lat, lon, toLat, toLon] = degrees;
  if (degrees.length === 2) return { lat, lon };
  return degrees.length === 4 ? { lat: toLat - lat, lon: toLon - lon } : null;
}

const ANYWHERE = /^[^\S\r\n]*OFFSET[^\S\r\n]*:/im;

/** Almost no file has one. */
export const hasOffsets = (doc: LineDoc): boolean => doc.everHad(ANYWHERE) && doc.order().some((id) => isOffset(doc.text(id)));

/** The shift that counts for the coordinates of a line, and for a new line right after it. */
export function shiftAt(doc: LineDoc, id: LineId): Shift {
  if (!doc.everHad(ANYWHERE)) return NO_SHIFT;
  const lines = doc.order().slice(0, doc.lineNumber(id)).map((line) => doc.text(line));
  const shifts = lines.filter(isOffset).map(parseOffset);
  return shifts.findLast((shift) => shift !== null) ?? NO_SHIFT;
}
