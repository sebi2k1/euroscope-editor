import { EditError, type Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import type { LatLon } from '../../geo/coords.ts';
import type { Exit, Piece } from '../ese.ts';
import { isBlank } from '../fields.ts';
import { coordLine, coordText } from './positions.ts';
import { appendTo, around, isEmptyLine } from './sections.ts';

/** The lines that belong to a taxiway piece or a runway exit, and what is done with all of them at once. */

/** The lines of a TAXI or EXIT block, from its header to its last line that isn't blank or a comment. */
export function blockLines(doc: LineDoc, header: LineId): LineId[] {
  const ids = doc.sections[doc.sectionOf(header)].ids;
  const start = doc.indexInSection(header);
  const next = ids.findIndex((id, i) => i > start && /^\s*(TAXI|EXIT|OFFSET)\s*:/i.test(doc.text(id)));
  const block = ids.slice(start, next < 0 ? undefined : next);
  return block.slice(0, block.findLastIndex((id) => !isBlank(doc.text(id))) + 1);
}

export const isFollowedByEmptyLine = (doc: LineDoc, header: LineId): boolean => isEmptyLine(doc, around(doc, blockLines(doc, header)).after);

/** Adds a block after the one of `after`, or at the end of [GROUND]. */
export function addBlock(tx: Tx, doc: LineDoc, header: string, pts: readonly LatLon[], after: Piece | undefined): LineId {
  if (!after) return appendTo(tx, doc, 'GROUND', (shift) => [header, ...pts.map((p) => coordText(p, shift))])[0];
  const lines = [header, ...pts.map((p) => coordLine(doc, after.pts[0]?.line ?? after.id, p))];
  const [last] = blockLines(doc, after.id).slice(-1);
  const added = tx.insertAfter(doc, last, isFollowedByEmptyLine(doc, after.id) ? ['', ...lines] : lines);
  return added[added.length - lines.length];
}

export function deletePieces(tx: Tx, doc: LineDoc, pieces: readonly Piece[]): void {
  for (const { id } of pieces) {
    const block = blockLines(doc, id);
    const { before, after } = around(doc, block);
    const isFirst = doc.indexInSection(id) === 1;
    // Don't leave two empty lines where one block stood between them.
    const isBetweenEmptyLines = isEmptyLine(doc, after) && (isEmptyLine(doc, before) || isFirst);
    tx.remove(doc, isBetweenEmptyLines ? [...block, after!] : block);
  }
}

/** Swaps the place of two exits in the file. EuroScope takes the first exit it can use. */
export function swapExits(tx: Tx, doc: LineDoc, first: Exit, second: Exit): void {
  if (doc.sectionOf(first.id) !== doc.sectionOf(second.id)) {
    throw new EditError('These exits are in different [GROUND] sections, so their order can’t be changed here.');
  }
  tx.swap(doc, blockLines(doc, first.id), blockLines(doc, second.id));
}
