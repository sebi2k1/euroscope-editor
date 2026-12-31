import { EditError, type Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import type { LatLon, Lookup } from '../../geo/coords.ts';
import { replaceSpan, splitComment } from '../fields.ts';
import { shiftAt, type Shift } from '../offset.ts';
import type { Segment } from '../sct.ts';
import { positionsIn } from '../spans.ts';
import { positionText, setPosition } from './positions.ts';
import { appendTo } from './sections.ts';
import { colorValue, filledText } from './values.ts';

/** Edits of the lines in [GEO]. */

const spansOf = (doc: LineDoc, segment: Segment, lookup?: Lookup) => positionsIn(splitComment(doc.text(segment.id)).data, 2, lookup);

const segmentText = (a: LatLon, b: LatLon, color: string, shift: Shift): string => `${positionText(a, shift)} ${positionText(b, shift)}${color && ` ${color}`}`;

export function setSegmentColor(tx: Tx, doc: LineDoc, segments: readonly Segment[], color: string, lookup?: Lookup): void {
  const value = colorValue(color);
  for (const segment of segments) {
    const spans = spansOf(doc, segment, lookup);
    const line = doc.text(segment.id);
    const end = spans?.positions[1].lon[1];
    if (spans?.color) tx.set(doc, segment.id, replaceSpan(line, spans.color, value));
    else if (end !== undefined) tx.set(doc, segment.id, replaceSpan(line, [end, end], ` ${value}`));
  }
}

/** Puts a point into a line, which makes it two lines. */
export function splitSegment(tx: Tx, doc: LineDoc, segment: Segment, at: LatLon, lookup?: Lookup): LineId {
  const [indent] = /^\s*/.exec(doc.text(segment.id))!;
  const [id] = tx.insertAfter(doc, segment.id, [indent + segmentText(at, segment.b, segment.color, shiftAt(doc, segment.id))]);
  setPosition(tx, doc, segment.id, 1, at, lookup);
  return id;
}

export function deleteSegments(tx: Tx, doc: LineDoc, segments: readonly Segment[], all: readonly Segment[], lookup?: Lookup): void {
  const gone = new Set(segments.map((s) => s.id));
  for (const segment of segments) {
    const name = spansOf(doc, segment, lookup)?.prefix ?? '';
    if (name.trim() === '') continue;
    // This line also names the group. The next line that stays takes the name over.
    const heir = all.slice(all.indexOf(segment) + 1).find((s) => !gone.has(s.id));
    if (!heir || heir.group !== segment.group || doc.sectionOf(heir.id) !== doc.sectionOf(segment.id)) continue;
    const own = spansOf(doc, heir, lookup)?.prefix ?? '';
    if (own.trim() === '') tx.set(doc, heir.id, name + doc.text(heir.id).slice(own.length));
  }
  tx.remove(doc, gone);
}

/** Adds connected lines after another one, or starts a new group at the end of [GEO]. */
export function addLines(tx: Tx, doc: LineDoc, group: string, color: string, pts: readonly LatLon[], after?: Segment): LineId[] {
  if (pts.length < 2) throw new EditError('A line needs at least two points.');
  const value = color && colorValue(color);
  const linesWith = (shift: Shift) => pts.slice(1).map((p, i) => segmentText(pts[i], p, value, shift));
  if (after) return tx.insertAfter(doc, after.id, linesWith(shiftAt(doc, after.id)));
  const name = filledText(group, 'A group name');
  return appendTo(tx, doc, 'GEO', (shift) => linesWith(shift).map((line, i) => (i === 0 ? `${name} ${line}` : line)));
}
