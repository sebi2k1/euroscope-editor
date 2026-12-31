import { EditError, type Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import { isOnEarth, snap, type LatLon, type Lookup } from '../../geo/coords.ts';
import { formatCoord } from '../../geo/notation.ts';
import { replaceSpan, splitComment } from '../fields.ts';
import { shiftAt, type Shift } from '../offset.ts';
import type { Segment } from '../sct.ts';
import { labelSpans, positionsIn, type PositionSpan } from '../spans.ts';

/** A position in a line. The second one of a segment is `pair` 1. */
export interface Place {
  line: LineId;
  pair?: 0 | 1;
}

/** Both ends of a line, with the places where they are written. */
export const lineEnds = ({ id, a, b }: Segment): (LatLon & Place)[] => [{ ...a, line: id, pair: 0 }, { ...b, line: id, pair: 1 }];

/** Moves everything listed to one place, so that what met there still meets. */
export function moveTogether(tx: Tx, doc: LineDoc, places: Iterable<Place>, to: LatLon, lookup?: Lookup): void {
  for (const { line, pair } of places) setPosition(tx, doc, line, pair ?? 0, snap(to), lookup);
}

export function setPosition(tx: Tx, doc: LineDoc, id: LineId, pair: 0 | 1, to: LatLon, lookup?: Lookup): void {
  const spans = spansAt(doc, id, pair, lookup);
  if (!spans) throw new EditError('This line has no coordinate to change.');
  const [lat, lon] = writtenLike(doc, id, spans, to);
  // The longitude comes second, so replacing it first keeps the latitude's position valid.
  tx.set(doc, id, replaceSpan(replaceSpan(doc.text(id), spans.lon, lon), spans.lat, lat));
}

/** Positions with a colon in between, and what stands in front of them. */
const COLON_POSITION = {
  GROUND: /^(\s*COORD\s*:\s*)([^\s:;]+)(\s*:\s*)([^\s:;]+)/i,
  FREETEXT: /^(\s*)([^\s:;]+)(\s*:\s*)([^\s:;]+)/,
};

function spansAt(doc: LineDoc, id: LineId, pair: 0 | 1, lookup?: Lookup): PositionSpan | undefined {
  const line = doc.text(id);
  const section = doc.sections[doc.sectionOf(id)].name;
  if (section === 'GROUND' || section === 'FREETEXT') return colonSpan(COLON_POSITION[section], line);
  if (section === 'LABELS') return labelSpans(line)?.positions[pair];
  const { data } = splitComment(line);
  return (positionsIn(data, 2, lookup) ?? positionsIn(data, 1))?.positions[pair];
}

function colonSpan(pattern: RegExp, line: string): PositionSpan | undefined {
  const [, before, latitude, between, longitude] = pattern.exec(line) ?? [];
  if (before === undefined) return undefined;
  const lat = before.length;
  const lon = lat + latitude.length + between.length;
  return { lat: [lat, lat + latitude.length], lon: [lon, lon + longitude.length] };
}

function written(at: LatLon, shift: Shift, latLike?: string, lonLike?: string): [lat: string, lon: string] {
  if (!isOnEarth(at)) throw new EditError('This position isn’t on earth.');
  return [formatCoord(at.lat - shift.lat, 'lat', latLike), formatCoord(at.lon - shift.lon, 'lon', lonLike)];
}

/** In the notation that a line has at `spans`, and with the shift that counts for it. */
function writtenLike(doc: LineDoc, id: LineId, spans: PositionSpan, at: LatLon): [lat: string, lon: string] {
  const line = doc.text(id);
  return written(at, shiftAt(doc, id), line.slice(...spans.lat), line.slice(...spans.lon));
}

/** A new position, such as `N055.01.00.000 E012.01.00.000`. */
export const positionText = (at: LatLon, shift: Shift, separator = ' '): string => written(snap(at), shift).join(separator);

export const coordText = (at: LatLon, shift: Shift): string => `COORD:${positionText(at, shift, ':')}`;

/** A new `COORD` line that looks like another one of its block. */
export function coordLine(doc: LineDoc, like: LineId, at: LatLon): string {
  const spans = spansAt(doc, like, 0);
  if (!spans) return coordText(at, shiftAt(doc, like));
  const [indent] = /^\s*/.exec(doc.text(like))!;
  return `${indent}COORD:${writtenLike(doc, like, spans, snap(at)).join(':')}`;
}

/** A new line of a region that looks like another one. */
export function pointLine(doc: LineDoc, like: LineId, at: LatLon): string {
  const spans = spansAt(doc, like, 0);
  if (!spans) return positionText(at, shiftAt(doc, like));
  const line = doc.text(like);
  const before = line.slice(0, spans.lat[0]);
  const between = line.slice(spans.lat[1], spans.lon[0]);
  return (before.trim() === '' ? before : '') + writtenLike(doc, like, spans, snap(at)).join(between);
}
