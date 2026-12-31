import { EditError, History, type Tx } from '../../src/core/files/history.ts';
import type { LineDoc, LineId } from '../../src/core/files/linedoc.ts';
import { placeKey, type LatLon } from '../../src/core/geo/coords.ts';
import * as edit from '../../src/core/sector/edit.ts';
import type { Exit, Taxi } from '../../src/core/sector/ese.ts';
import type { EseModel } from '../../src/core/sector/ese-model.ts';
import type { Region } from '../../src/core/sector/sct.ts';
import type { SctModel } from '../../src/core/sector/sct-model.ts';

/** Random edits for the tests on real files, with every edit the app has. */

/** `ROUNDS=10 npm run test:real` looks ten times as hard. */
export const ROUNDS = Number(process.env.ROUNDS ?? 1);

/** Random numbers that are the same on every run, so that a failure can be repeated. */
export class Random {
  #state: number;
  constructor(seed: number) {
    this.#state = seed;
  }
  below(n: number): number {
    this.#state = (Math.imul(this.#state, 1103515245) + 12345) & 0x7fffffff;
    return Math.floor((this.#state / 0x80000000) * n);
  }
  pick<T>(list: readonly T[]): T {
    if (list.length === 0) throw new EditError('nothing to pick from');
    return list[this.below(list.length)];
  }
  /** A place up to about 30 m away. */
  near(p: LatLon): LatLon {
    return { lat: p.lat + (this.below(600) - 300) * 1e-6, lon: p.lon + (this.below(600) - 300) * 1e-6 };
  }
}

export type Edit<M> = (tx: Tx, doc: LineDoc, m: M, r: Random) => void;

const taxis = (m: EseModel): Taxi[] => m.pieces.filter((p) => p.kind === 'taxi').filter((p) => p.pts.length > 1);
const exits = (m: EseModel): Exit[] => m.pieces.filter((p) => p.kind === 'exit');
const areas = (m: SctModel): Region[] => m.regions.filter((g) => g.pts.length > 0);
/** Up to five that follow each other. */
const run = <T>(list: readonly T[], r: Random): T[] => {
  const at = list.indexOf(r.pick(list));
  return list.slice(at, at + 1 + r.below(5));
};
const isSamePlace = (a: LatLon, b: LatLon) => placeKey(a) === placeKey(b);

export const ESE_EDITS: Record<string, Edit<EseModel>> = {
  moveJunction(tx, doc, m, r) {
    const v = r.pick(r.pick(taxis(m)).pts);
    edit.moveTogether(tx, doc, m.pieces.flatMap((p) => p.pts).filter((q) => isSamePlace(q, v)), r.near(v));
  },
  dropOnPiece(tx, doc, m, r) {
    const piece = r.pick(taxis(m));
    const [a, b] = r.pick(taxis(m)).pts;
    const to = { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 };
    edit.moveTogether(tx, doc, [piece.pts[0]], to);
    edit.splitWhereTouched(tx, doc, m.pieces, to, new Set([piece.id]));
  },
  properties(tx, doc, m, r) {
    const values = [{ name: `T${r.below(99)}` }, { speed: `${5 + r.below(30)}` }, { flag: r.pick([null, 1, 2, 3]) }, { end: r.pick(['', 'V123', 'ÄÖ1']) }];
    edit.setTaxi(tx, doc, r.pick(taxis(m)), r.pick(values));
  },
  exitProperties(tx, doc, m, r) {
    const values = [{ name: `X${r.below(99)}` }, { runway: '09' }, { side: 'LEFT' }, { speed: '40' }];
    edit.setExit(tx, doc, r.pick(exits(m)), r.pick(values));
  },
  addPoint(tx, doc, m, r) {
    const piece = r.pick(taxis(m));
    const i = r.below(piece.pts.length - 1);
    edit.insertVertex(tx, doc, piece, i, r.near(piece.pts[i]));
  },
  deletePoint(tx, doc, m, r) {
    const piece = r.pick(taxis(m));
    edit.deleteVertex(tx, doc, piece, r.below(piece.pts.length));
  },
  split(tx, doc, m, r) {
    const piece = r.pick(taxis(m).filter((p) => p.pts.length > 2));
    edit.splitPiece(tx, doc, piece, 1 + r.below(piece.pts.length - 2));
  },
  join(tx, doc, m, r) {
    const a = r.pick(taxis(m));
    const end = a.pts[a.pts.length - 1];
    const b = r.pick(taxis(m).filter((p) => p !== a && (isSamePlace(p.pts[0], end) || isSamePlace(p.pts[p.pts.length - 1], end))));
    edit.joinPieces(tx, doc, a, b, 1, isSamePlace(b.pts[0], end) ? 0 : 1);
  },
  reverse: (tx, doc, m, r) => edit.reversePiece(tx, doc, r.pick(m.pieces.filter((p) => p.pts.length > 1))),
  remove: (tx, doc, m, r) => edit.deletePieces(tx, doc, [r.pick(m.pieces)]),
  exitOrder(tx, doc, m, r) {
    const second = r.pick(exits(m).slice(1));
    edit.swapExits(tx, doc, exits(m)[exits(m).indexOf(second) - 1], second);
  },
  addTaxi(tx, doc, m, r) {
    const like = r.pick(m.pieces.filter((p) => p.pts.length > 0));
    const at = like.pts[0];
    edit.addTaxi(tx, doc, { name: 'NEW', speed: '15', flag: r.pick([null, 1]), end: r.pick(['', 'H1']) }, [at, r.near(at), r.near(at)], r.pick([like, undefined]));
  },
  addExit(tx, doc, m, r) {
    const like = r.pick(exits(m));
    edit.addExit(tx, doc, { runway: like.runway, name: 'NEW', side: 'RIGHT', speed: '25' }, [like.pts[0], r.near(like.pts[0])], like);
  },
  label(tx, doc, m, r) {
    const label = r.pick(m.labels);
    const [act] = [r.below(4)];
    if (act === 0) edit.setPosition(tx, doc, label.id, 0, r.near(label));
    else if (act === 1) edit.setLabel(tx, doc, label, r.pick([{ text: 'New text' }, { group: 'New group' }]));
    else if (act === 2) edit.addFreetext(tx, doc, label.group, 'Süd 1', r.near(label), label);
    else edit.deleteLabels(tx, doc, [label]);
  },
};

export const SCT_EDITS: Record<string, Edit<SctModel>> = {
  areaPoint(tx, doc, m, r) {
    const area = r.pick(areas(m));
    const i = r.below(area.pts.length);
    const act = r.below(3);
    if (act === 0) edit.setPosition(tx, doc, r.pick(area.pts).line, 0, r.near(area.pts[0]));
    else if (act === 1) edit.insertRegionPoint(tx, doc, area, i, r.near(area.pts[i]));
    else edit.deleteRegionPoint(tx, doc, area, i);
  },
  areaColour: (tx, doc, m, r) => edit.setRegionColor(tx, doc, r.pick(m.regions), r.pick(['someColour', '255'])),
  areaName: (tx, doc, m, r) => edit.renameRegion(tx, doc, r.pick(m.regions), `Area${r.below(99)}`, m.regions),
  areaOrder(tx, doc, m, r) {
    const area = r.pick(m.regions.slice(1));
    const pair = [m.regions[m.regions.indexOf(area) - 1], area];
    if (r.below(2)) pair.reverse();
    edit.moveRegion(tx, doc, pair[0], pair[1], m.regions);
  },
  areaGone: (tx, doc, m, r) => edit.deleteRegion(tx, doc, r.pick(m.regions), m.regions),
  areaNew(tx, doc, m, r) {
    const like = r.pick(areas(m));
    const at = like.pts[0];
    edit.addRegion(tx, doc, 'New area', 'someColour', [at, r.near(at), r.near(at)], m.regions, r.pick([like, undefined]));
  },
  lineMove(tx, doc, m, r) {
    const line = r.pick(m.segments('GEO'));
    edit.setPosition(tx, doc, line.id, r.pick([0, 1]), r.near(line.a), m.lookup);
  },
  lineSplit(tx, doc, m, r) {
    const line = r.pick(m.segments('GEO'));
    edit.splitSegment(tx, doc, line, r.near(line.a), m.lookup);
  },
  lineColour: (tx, doc, m, r) => edit.setSegmentColor(tx, doc, run(m.segments('GEO'), r), 'someColour', m.lookup),
  lineGone: (tx, doc, m, r) => edit.deleteSegments(tx, doc, run(m.segments('GEO'), r), m.segments('GEO'), m.lookup),
  lineNew(tx, doc, m, r) {
    const line = r.pick(m.segments('GEO'));
    edit.addLines(tx, doc, 'New lines', 'someColour', [line.a, line.b, r.near(line.b)], r.pick([line, undefined]));
  },
  label(tx, doc, m, r) {
    const label = r.pick(m.labels);
    if (r.below(2)) edit.setLabel(tx, doc, label, r.pick([{ text: 'New' }, { color: 'someColour' }]));
    else edit.setPosition(tx, doc, label.id, 0, r.near(label));
  },
  colour: (tx, doc, m, r) => edit.setDefine(tx, doc, r.pick(m.defines).id, r.below(1 << 24)),
};

/** Thirty random edits, and the original lines that they touched. */
export function editAtRandom<M>(doc: LineDoc, model: M, edits: Record<string, Edit<M>>, r: Random, used = new Map<string, number>()): { history: History; touched: Set<LineId> } {
  const history = new History();
  const touched = new Set<LineId>();
  for (let i = 0; i < 30; i++) {
    const kind = r.pick(Object.keys(edits));
    try {
      history.run(kind, (tx) => {
        edits[kind](tx, doc, model, r);
        for (const { op } of tx.steps) for (const id of op.t === 'set' ? [op.id] : op.t === 'splice' ? op.del : []) touched.add(id);
        used.set(kind, (used.get(kind) ?? 0) + 1);
      });
    } catch (e) {
      // Refusing is fine as long as nothing is left behind, which the comparisons of the tests would show.
      if (!(e instanceof EditError)) throw e;
    }
  }
  return { history, touched };
}
