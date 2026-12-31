import type { Tx } from '../../core/files/history.ts';
import type { LineId } from '../../core/files/linedoc.ts';
import type { LatLon } from '../../core/geo/coords.ts';
import * as edit from '../../core/sector/edit.ts';
import type { Exit, Piece, Taxi } from '../../core/sector/ese.ts';
import { countedNames, nextName } from '../../core/sector/names.ts';
import { jointOf } from '../../core/sector/network.ts';
import { runwayForExit } from '../../core/sector/runways.ts';
import { app } from '../app.ts';
import type { Snap } from '../map/pointer/snap.ts';

const selectPiece = (id: LineId): void => {
  app.selection = { kind: 'pieces', ids: [id], vertex: null };
};

export function setTaxis(pieces: readonly Taxi[], change: Partial<edit.TaxiValues>): void {
  const [what] = Object.keys(change);
  app.edit(pieces.length > 1 ? `Change ${what} of ${pieces.length} pieces` : `Change ${what}`, (tx) => {
    for (const piece of pieces) edit.setTaxi(tx, app.files.ese!.doc, piece, change);
  });
}

export function setExit(exit: Exit, change: Partial<edit.ExitValues>): void {
  app.edit(`Change ${Object.keys(change)[0]}`, (tx) => edit.setExit(tx, app.files.ese!.doc, exit, change));
}

export function swapExits(a: Exit, b: Exit): void {
  app.edit('Change exit order', (tx) => edit.swapExits(tx, app.files.ese!.doc, a, b));
}

/** Splits the selected piece at its marked point. */
export function splitSelected(): void {
  const { selection } = app;
  const [piece] = app.selected.pieces;
  if (selection?.kind !== 'pieces' || selection.vertex === null || piece?.kind !== 'taxi') return;
  const { vertex } = selection;
  app.edit('Split piece', (tx) => edit.splitPiece(tx, app.files.ese!.doc, piece, vertex));
}

export function reverseSelected(): void {
  const [piece] = app.selected.pieces;
  if (piece) app.edit('Reverse piece', (tx) => edit.reversePiece(tx, app.files.ese!.doc, piece));
}

export function joinSelected(): void {
  const [a, b] = app.selected.pieces;
  if (a?.kind !== 'taxi' || b?.kind !== 'taxi') return;
  const joint = jointOf(a, b);
  if (!joint) return;
  app.edit('Join pieces', (tx) => {
    edit.joinPieces(tx, app.files.ese!.doc, a, b, ...joint);
    selectPiece(a.id);
  });
}

const isTaxi = (p: Piece | undefined): p is Taxi => p?.kind === 'taxi';
const isExit = (p: Piece | undefined): p is Exit => p?.kind === 'exit';

/** The last piece of the same kind at this airport, so that new blocks end up next to their relatives. */
function lastPiece(isAlike: (p: Piece) => boolean): Piece | undefined {
  const pieces = app.airports.here?.pieces ?? [];
  return pieces.findLast(isAlike) ?? pieces.at(-1);
}

/** A speed to take over for a new piece, unless there is something wrong with it. */
const speedLike = (piece: Piece | undefined): string => (piece && /^\d+$/.test(piece.speed) && Number(piece.speed) > 0 ? piece.speed : '15');

/** Splits the piece that the end of a new one was snapped to. */
function connect(tx: Tx, id: LineId, end: LatLon, snap: Snap | null | undefined): void {
  const { doc, model } = app.files.ese!;
  if (snap?.through) edit.splitWhereTouched(tx, doc, model.pieces, end, new Set([id]));
}

/** What isn't filled in is taken over from the piece that the new one starts on, or ends on, or the last one. */
export function createTaxi(pts: readonly LatLon[], snaps: readonly (Snap | null)[]): void {
  const { taxi } = app.drafts;
  const after = lastPiece(isTaxi);
  const from = snaps[0]?.piece;
  const like = [from, snaps.at(-1)?.piece, after].find(isTaxi);
  const names = countedNames(app.airports.here?.network.taxis ?? []);
  const values = {
    name: taxi.name.trim() || nextName(from?.name ?? '', names) || 'NEW',
    speed: taxi.speed.trim() || speedLike(like),
    // Flag 0 would lock everybody out.
    flag: taxi.flag !== 'same' ? taxi.flag : like?.flag !== 0 && like ? like.flag : 1,
    end: taxi.end,
  };
  app.edit('Draw taxiway', (tx) => {
    const id = edit.addTaxi(tx, app.files.ese!.doc, values, pts, after);
    connect(tx, id, pts[0], snaps[0]);
    connect(tx, id, pts[pts.length - 1], snaps.at(-1));
    selectPiece(id);
  });
  app.drafts.taxi = { ...taxi, name: '', end: '' };
  app.showNew();
}

export function createExit(pts: readonly LatLon[], snaps: readonly (Snap | null)[]): void {
  const { exit } = app.drafts;
  const { runway, side } = runwayForExit(pts, app.airports.here?.runways ?? []) ?? { runway: '', side: 'RIGHT' };
  const end = snaps.at(-1);
  const after = lastPiece((p) => isExit(p) && p.runway === runway);
  const like = isExit(after) ? after : lastPiece(isExit);
  const values = { runway, side, name: exit.name.trim() || end?.piece?.name || 'NEW', speed: exit.speed.trim() || speedLike(isExit(like) ? like : undefined) };
  app.edit('Draw exit', (tx) => {
    const id = edit.addExit(tx, app.files.ese!.doc, values, pts, after);
    connect(tx, id, pts[pts.length - 1], end);
    selectPiece(id);
  });
  app.drafts.exit = { ...exit, name: '' };
  app.showNew();
}
