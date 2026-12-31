import { EditError, type Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import { snap, type LatLon } from '../../geo/coords.ts';
import type { Piece } from '../ese.ts';
import { coordLine, setPosition } from './positions.ts';

/** Edits the points of taxiway pieces and runway exits. */

/** Adds a point after point number `after` and returns its line. */
export function insertVertex(tx: Tx, doc: LineDoc, piece: Piece, after: number, at: LatLon): LineId {
  const { line } = piece.pts[after];
  return tx.insertAfter(doc, line, [coordLine(doc, line, at)])[0];
}

export function deleteVertex(tx: Tx, doc: LineDoc, piece: Piece, index: number): void {
  if (piece.pts.length <= 2) throw new EditError('A piece needs at least two points. Delete the whole piece instead.');
  tx.remove(doc, [piece.pts[index].line]);
}

/** Gives a piece another course. Lines are used again as far as they go. */
export function setPoints(tx: Tx, doc: LineDoc, piece: Piece, pts: readonly LatLon[]): void {
  if (pts.length < 2) throw new EditError('A piece needs at least two points.');
  const kept = piece.pts.slice(0, pts.length);
  // A line whose place stays is left as it is written.
  const moved = kept.map((v, i) => ({ line: v.line, from: v, to: pts[i] })).filter(({ from, to }) => from.lat !== to.lat || from.lon !== to.lon);
  for (const { line, to } of moved) setPosition(tx, doc, line, 0, snap(to));
  const last = kept[kept.length - 1].line;
  tx.insertAfter(doc, last, pts.slice(kept.length).map((p) => coordLine(doc, last, p)));
  tx.remove(doc, piece.pts.slice(kept.length).map((v) => v.line));
}

/** Writes the points in the opposite order. Each line moves as a whole, comment included. */
export function reversePiece(tx: Tx, doc: LineDoc, piece: Piece): void {
  const lines = piece.pts.map((v) => v.line);
  for (let i = 0, j = lines.length - 1; i < j; i++, j--) tx.swap(doc, [lines[i]], [lines[j]]);
}
