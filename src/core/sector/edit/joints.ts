import { EditError, type Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import { isSamePlace, nearestOnSegment, snap, type LatLon } from '../../geo/coords.ts';
import type { Piece, Taxi } from '../ese.ts';
import { splitComment } from '../fields.ts';
import { firstOf, lastOf, type Side } from '../network.ts';
import { deletePieces, isFollowedByEmptyLine } from './blocks.ts';
import { insertVertex, reversePiece } from './piece-points.ts';
import { setTaxi } from './pieces.ts';

/** Splits taxiway pieces and joins them. */

/**
 * Cuts a piece in two at one of its inner points. The second half gets a header of its own right there in the file. The
 * end point name belongs to the last coordinate, so it moves to the second half. Returns the header of that half.
 */
export function splitPiece(tx: Tx, doc: LineDoc, piece: Taxi, index: number): LineId {
  if (index <= 0 || index >= piece.pts.length - 1) throw new EditError('A piece can only be split between its ends.');
  const { line } = piece.pts[index];
  const withoutComment = (id: LineId) => splitComment(doc.text(id)).data.trimEnd();
  const half = [withoutComment(piece.id), withoutComment(line)];
  const added = tx.insertAfter(doc, line, isFollowedByEmptyLine(doc, piece.id) ? ['', ...half] : half);
  if (piece.end !== '') setTaxi(tx, doc, piece, { end: '' });
  return added[added.length - half.length];
}

/** Splits a piece where another one touches it between two points. */
export function splitAt(tx: Tx, doc: LineDoc, piece: Taxi, segment: number, at: LatLon): LineId {
  const line = insertVertex(tx, doc, piece, segment, at);
  const pts = piece.pts.toSpliced(segment + 1, 0, { line, ...snap(at) });
  return splitPiece(tx, doc, { ...piece, pts }, segment + 1);
}

const TOUCH_METRES = 0.05;

/**
 * Splits every piece that passes through a place without ending there, so that an end placed there joins them. `except`
 * holds the pieces that were just moved or drawn. Returns how many were split.
 */
export function splitWhereTouched(tx: Tx, doc: LineDoc, pieces: readonly Piece[], at: LatLon, except: ReadonlySet<LineId>): number {
  const isAt = (p: LatLon) => isSamePlace(p, at);
  let count = 0;
  for (const piece of pieces) {
    if (piece.kind !== 'taxi' || except.has(piece.id) || piece.pts.length < 2 || isAt(firstOf(piece)) || isAt(lastOf(piece))) continue;
    const point = piece.pts.findIndex(isAt);
    const segment = piece.pts.findIndex((p, i) => i + 1 < piece.pts.length && nearestOnSegment(at, p, piece.pts[i + 1]).metres < TOUCH_METRES);
    if (point > 0) splitPiece(tx, doc, piece, point);
    else if (segment >= 0) splitAt(tx, doc, piece, segment, at);
    else continue;
    count++;
  }
  return count;
}

/**
 * Turns two pieces that meet into one. The first keeps its header, so its speed and usage flag count from now on. An end
 * point name has to stay at the last coordinate, which decides the direction of the result.
 */
export function joinPieces(tx: Tx, doc: LineDoc, a: Taxi, b: Taxi, aSide: Side, bSide: Side): void {
  const lost = (aSide === 1 && a.end) || (bSide === 1 && b.end);
  if (lost) throw new EditError(`“${lost}” is the name of the point where the two pieces meet. Joining them would lose it.`);
  if (a.end !== '' && b.end !== '') throw new EditError(`A piece can only have one end point name, and these have “${a.end}” and “${b.end}”.`);
  const awayFromJoint = (bSide === 0 ? b.pts : b.pts.toReversed()).slice(1).map((v) => doc.text(v.line));
  if (aSide === 0 && b.end === '') {
    // b leads up to the joint and a goes on from there, as it already does.
    tx.insertAt(doc, doc.sectionOf(a.id), doc.indexInSection(firstOf(a).line), awayFromJoint.toReversed());
  } else {
    if (aSide === 0) reversePiece(tx, doc, a);
    tx.insertAfter(doc, (aSide === 0 ? firstOf(a) : lastOf(a)).line, awayFromJoint);
    if (b.end !== '') setTaxi(tx, doc, a, { end: b.end });
  }
  deletePieces(tx, doc, [b]);
}
