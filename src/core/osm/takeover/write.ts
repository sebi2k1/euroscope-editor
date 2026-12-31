import type { Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import { isSamePlace } from '../../geo/coords.ts';
import { addTaxi, reversePiece, setPoints, setTaxi, splitAt, splitPiece } from '../../sector/edit.ts';
import type { Piece, Taxi } from '../../sector/ese.ts';
import { taxiwayOf } from '../../sector/names.ts';
import { endOf, stretchAt, type Part, type Plan } from './plan.ts';

/** Writes a plan into the file. `pieces` reads those of the file as it is by then. Returns the ones that are new or changed. */
export function writePlan(plan: Plan, tx: Tx, doc: LineDoc, pieces: () => readonly Piece[]): LineId[] {
  const ids = new Map([...plan.parts].flatMap(([piece, parts]) => [...splitInto(tx, doc, piece, parts)]));
  if (plan.changed.size > 0) changeParts(tx, doc, plan.changed, new Map(pieces().map((piece) => [piece.id, piece])), ids);
  return [...[...plan.changed].flatMap((part) => ids.get(part) ?? []), ...addFresh(tx, doc, plan, ids)];
}

/** Splits a piece of the file into its parts. It begins with the last one, so that what comes before stays where it is. */
function splitInto(tx: Tx, doc: LineDoc, piece: Taxi, parts: readonly Part[]): Map<Part, LineId> {
  const ids = new Map([[parts[0], piece.id]]);
  let rest = piece;
  for (const part of parts.slice(1).reverse()) {
    const at = part.turned ? endOf(part) : part.pts[0];
    const point = rest.pts.findIndex((p) => isSamePlace(p, at));
    const stretch = stretchAt(rest.pts, at);
    ids.set(part, point > 0 ? splitPiece(tx, doc, rest, point) : splitAt(tx, doc, rest, stretch, at));
    rest = { ...rest, end: '', pts: [...rest.pts.slice(0, point > 0 ? point : stretch + 1), { ...at, line: -1 }] };
  }
  return ids;
}

function changeParts(tx: Tx, doc: LineDoc, changed: Iterable<Part>, pieces: ReadonlyMap<LineId, Piece>, ids: ReadonlyMap<Part, LineId>): void {
  for (const part of changed) {
    const piece = pieces.get(ids.get(part) ?? -1);
    if (piece?.kind !== 'taxi') continue;
    if (part.turned) reversePiece(tx, doc, piece);
    if (part.moved) setPoints(tx, doc, piece, part.pts);
    if (part.end !== piece.end) setTaxi(tx, doc, piece, { end: part.end });
  }
}

/** Adds new pieces after the last one of their taxiway, or after everything else. */
function addFresh(tx: Tx, doc: LineDoc, plan: Plan, ids: ReadonlyMap<Part, LineId>): LineId[] {
  const lastOfTaxiway = new Map<string, Taxi>();
  let last: Taxi | undefined;
  for (const [piece, parts] of plan.parts) {
    last = { ...piece, id: ids.get(parts[parts.length - 1])! };
    lastOfTaxiway.set(taxiwayOf(piece.name), last);
  }
  return plan.fresh.map((part) => {
    const taxiway = taxiwayOf(part.name);
    const before = lastOfTaxiway.get(taxiway) ?? last;
    const id = addTaxi(tx, doc, part, part.pts, before);
    const added: Taxi = { kind: 'taxi', id, name: part.name, speed: part.speed, flag: part.flag, end: part.end, pts: before?.pts ?? [] };
    if (before?.id === last?.id) last = added;
    lastOfTaxiway.set(taxiway, added);
    return id;
  });
}
