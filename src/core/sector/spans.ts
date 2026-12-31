import type { LatLon, Lookup } from '../geo/coords.ts';
import { parseCoord } from '../geo/notation.ts';
import { spanOf, splitComment, type Span } from './fields.ts';
import type { Shift } from './offset.ts';

/** Where the positions of a line stand in it. */
export interface Spans {
  /** What comes before the first position: a name, a colour, an indent or nothing. */
  prefix: string;
  positions: PositionSpan[];
  /** The word after the last position. */
  color: Span | null;
}

export interface PositionSpan {
  lat: Span;
  lon: Span;
}

const LATITUDE = String.raw`[NS]\d{1,3}(?:\.\d+)+`;
const LONGITUDE = String.raw`[EW]\d{1,3}(?:\.\d+)+`;
const POSITION = String.raw`(${LATITUDE})(\s+)(${LONGITUDE})`;

/** Every character is in a group, so that the lengths of the groups tell where they stand. */
const patternOf = (positions: string): RegExp => new RegExp(String.raw`^(|.*?\s)${positions}(?=\s|$)(\s*)(\S*)`, 'i');
const PATTERNS = { 1: patternOf(POSITION), 2: patternOf(String.raw`${POSITION}(\s+)${POSITION}`) };

/**
 * Finds the first place in a line without its comment where this many positions follow each other. In a segment, a
 * latitude or a longitude can also be the name of a point, usually the same name twice.
 */
export function positionsIn(data: string, count: 1 | 2, lookup?: Lookup): Spans | null {
  const groups = PATTERNS[count].exec(data)?.slice(1);
  if (!groups) return count === 2 && lookup ? namedPositionsIn(data, lookup) : null;
  let end = 0;
  const spans = groups.map((text): Span => [end, (end += text.length)]);
  const positions = Array.from({ length: count }, (_, i) => ({ lat: spans[1 + 4 * i], lon: spans[3 + 4 * i] }));
  return { prefix: groups[0], positions, color: groups[groups.length - 1] === '' ? null : spans[spans.length - 1] };
}

const ONLY_LATITUDE = new RegExp(`^${LATITUDE}$`, 'i');
const ONLY_LONGITUDE = new RegExp(`^${LONGITUDE}$`, 'i');

function namedPositionsIn(data: string, lookup: Lookup): Spans | null {
  const words = [...data.matchAll(/\S+/g)];
  const isOne = (i: number, pattern: RegExp) => pattern.test(words[i][0]) || lookup(words[i][0]) !== undefined;
  const isPosition = (i: number) => isOne(i, ONLY_LATITUDE) && isOne(i + 1, ONLY_LONGITUDE);
  for (let i = 0; i + 3 < words.length; i++) {
    if (!isPosition(i) || !isPosition(i + 2)) continue;
    const [lat, lon, lat2, lon2, color] = words.slice(i, i + 5).map(spanOf);
    return { prefix: data.slice(0, words[i].index), positions: [{ lat, lon }, { lat: lat2, lon: lon2 }], color: color ?? null };
  }
  return null;
}

/** The same for a line that begins with a text in quotation marks, which can hold anything. */
export const labelSpans = (line: string): Spans | null => positionsIn(splitComment(line.replace(/"[^"]*"/, (text) => '"'.padEnd(text.length, '_'))).data, 1);

/** The place that a position means, or null if it can't be read. */
export function placeOf(data: string, { lat, lon }: PositionSpan, shift: Shift, lookup?: Lookup): LatLon | null {
  const degrees = (span: Span, axis: keyof LatLon): number | undefined => {
    const written = parseCoord(data.slice(...span), axis);
    return written === null ? lookup?.(data.slice(...span))?.[axis] : written + shift[axis];
  };
  const [y, x] = [degrees(lat, 'lat'), degrees(lon, 'lon')];
  return y === undefined || x === undefined ? null : { lat: y, lon: x };
}

const ANY_LATITUDE = new RegExp(LATITUDE, 'i');

export const mentionsLatitude = (data: string): boolean => ANY_LATITUDE.test(data);
