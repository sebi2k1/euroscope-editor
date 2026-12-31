import type { Tx } from '../files/history.ts';
import type { LineDoc } from '../files/linedoc.ts';
import type { Finding, RuleName } from '../findings.ts';
import { isSamePlace, placeKey, type LatLon } from '../geo/coords.ts';
import { deletePieces, deleteVertex, moveTogether, reversePiece, setExit, splitAt } from './edit.ts';
import type { Exit, Piece, Taxi } from './ese.ts';
import { nearMisses, unsplitJunctions, type NearMiss } from './loose-ends.ts';
import { pieceTitle } from './names.ts';
import { endOf, lastOf, type End, type Network, type Side } from './network.ts';
import { alongRunway, runwayOf, sideOf } from './runways.ts';
import type { Runway } from './sct.ts';

/** The limits were set by running the checks on real ground networks, so that normal files stay quiet. */

/** Ends closer than this are reported as nearly touching. */
const GAP_METRES = 5;
/** An end this close to the middle of another piece is taken as touching it. */
const TOUCH_METRES = 1;
const CENTRELINE_METRES = 30;
/** Exits that begin this close to each other count as being at the same place. */
const SAME_EXIT_METRES = 5;

/** What is wrong with a piece. Without a place of its own, it is shown at the first point. */
interface Problem {
  rule: RuleName;
  piece: Piece;
  text: string;
  at?: LatLon;
  fix?: { label: string; run: (tx: Tx, doc: LineDoc) => void };
}

export function checkGround(doc: LineDoc, net: Network, runways: readonly Runway[]): Finding[] {
  const problems = [
    ...unsplit(net),
    ...gaps(net),
    ...islands(net),
    ...net.taxis.flatMap((piece) => problemsOfTaxi(piece, net)),
    ...twins(net.taxis),
    ...sharedEndNames(net.taxis),
    ...net.exits.flatMap((exit) => problemsOfExit(exit, net, runways)),
    ...exitOrder(net.exits, runways),
    ...[...net.taxis, ...net.exits].flatMap(repeatedPoint),
  ];
  return problems.map(({ rule, piece, text, at, fix }) => ({
    rule,
    text,
    doc,
    line: piece.id,
    piece: piece.id,
    at: at ?? piece.pts[0],
    fix: fix && { label: fix.label, run: (tx) => fix.run(tx, doc) },
  }));
}

const metres = (m: number): string => (m < 0.095 ? `${Math.round(m * 100)} cm` : `${m.toFixed(m < 10 ? 1 : 0)} m`);

/** A stand or holding point may well end beside another piece. */
const isNamed = ({ piece, side }: End): boolean => piece.end !== '' && side === 1;

function unsplit(net: Network): (Problem & { at: LatLon })[] {
  const touching = unsplitJunctions(net, TOUCH_METRES).filter((u) => !isNamed(u.end));
  return touching.map(({ end: { piece, side }, through, segment }) => {
    const at = endOf(piece, side);
    const fix = { label: `Split ${through.name || 'it'} here`, run: (tx: Tx, doc: LineDoc) => void splitAt(tx, doc, through, segment, at) };
    return { rule: 'unsplit', piece, text: `${pieceTitle(piece)} ends on ${pieceTitle(through)}, between two of its ends.`, at, fix };
  });
}

function gaps(net: Network): Problem[] {
  const keyOf = ({ piece, side }: End) => placeKey(endOf(piece, side));
  const touching = new Set(unsplit(net).map((p) => placeKey(p.at)));
  const isGap = ({ end, other }: NearMiss) => !isNamed(end) && !touching.has(keyOf(end)) && other.ends.every((e) => e.piece !== end.piece);
  // Two loose ends facing each other are one gap.
  const pairs = Map.groupBy(nearMisses(net, GAP_METRES).filter(isGap), ({ end, other }) => [keyOf(end), other.key].sort().join('|'));
  return [...pairs.values()].map(([{ end, other, metres: away }]) => {
    const vertex = endOf(end.piece, end.side);
    const text = `${pieceTitle(end.piece)} ends ${metres(away)} from ${pieceTitle(other.ends[0].piece)}.`;
    return { rule: 'gap', piece: end.piece, text, at: vertex, fix: { label: 'Join them', run: (tx, doc) => moveTogether(tx, doc, [vertex], other) } };
  });
}

function islands(net: Network): Problem[] {
  return net.islands.slice(1).map((members) => {
    const names = [...new Set(members.map((m) => m.end || m.name))];
    const some = names.slice(0, 3).join(', ') + (names.length > 3 ? ` and ${names.length - 3} more` : '');
    return { rule: 'island', piece: members[0], text: `${members.length} ${members.length === 1 ? 'piece' : 'pieces'}: ${some}` };
  });
}

function problemsOfTaxi(piece: Taxi, net: Network): Problem[] {
  const title = pieceTitle(piece);
  if (piece.pts.length < 2) return [tooShort(piece, title)];
  const endsAt = (side: Side) => net.junctions.get(placeKey(endOf(piece, side)))!.ends.length;
  const found: Problem[] = [];
  if (piece.end !== '' && endsAt(0) === 1 && endsAt(1) > 1) {
    const text = `${piece.end} is the end of ${piece.name}, but the loose end is the other one.`;
    found.push({ rule: 'backwards', piece, text, at: lastOf(piece), fix: { label: 'Reverse the piece', run: (tx, doc) => reversePiece(tx, doc, piece) } });
  }
  if (!isSpeed(piece.speed)) found.push(withoutSpeed(piece, title));
  if (piece.flag === 0) found.push({ rule: 'unusable', piece, text: title });
  if (piece.flag !== null && piece.flag > 3) found.push({ rule: 'flag', piece, text: `${title}: usage flag ${piece.flag}` });
  return found;
}

const tooShort = (piece: Piece, title: string): Problem => ({
  rule: 'short',
  piece,
  text: `${title} has ${piece.pts.length === 0 ? 'no points' : 'one point'}.`,
  fix: { label: 'Delete it', run: (tx, doc) => deletePieces(tx, doc, [piece]) },
});

const isSpeed = (speed: string): boolean => /^\d+$/.test(speed) && Number(speed) > 0;

const withoutSpeed = (piece: Piece, title: string): Problem => ({ rule: 'speed', piece, text: `${title}: ${piece.speed === '' ? 'no speed' : `speed “${piece.speed}”`}` });

function twins(taxis: readonly Taxi[]): Problem[] {
  const shapeOf = ({ pts }: Taxi) => [pts.map(placeKey).join(' '), pts.map(placeKey).reverse().join(' ')].sort()[0];
  const byShape = Map.groupBy(taxis.filter((t) => t.pts.length > 1), shapeOf);
  const isTwinOf = (first: Taxi) => (piece: Taxi): Problem => ({
    rule: 'twin',
    piece,
    text: `${pieceTitle(piece)} and ${pieceTitle(first)}`,
    fix: { label: 'Delete the second', run: (tx, doc) => deletePieces(tx, doc, [piece]) },
  });
  return [...byShape.values()].flatMap(([first, ...others]) => others.map(isTwinOf(first)));
}

function sharedEndNames(taxis: readonly Taxi[]): Problem[] {
  const byName = Map.groupBy(taxis.filter((t) => t.pts.length > 1 && t.end !== ''), (t) => t.end);
  return [...byName].flatMap(([name, [, piece, ...more]]) => (piece ? [{ rule: 'endname', piece, text: `${name}: ${more.length + 2} pieces`, at: lastOf(piece) }] : []));
}

function repeatedPoint(piece: Piece): Problem[] {
  const i = piece.pts.findIndex((p, n) => n > 0 && isSamePlace(p, piece.pts[n - 1]));
  if (i < 0) return [];
  const fix: Problem['fix'] = { label: 'Remove one', run: (tx, doc) => deleteVertex(tx, doc, piece, i) };
  return [{ rule: 'repeat', piece, text: `${pieceTitle(piece)}, point ${i + 1}`, at: piece.pts[i], fix: piece.pts.length > 2 ? fix : undefined }];
}

function problemsOfExit(exit: Exit, net: Network, runways: readonly Runway[]): Problem[] {
  const title = `Exit ${pieceTitle(exit)}`;
  if (exit.pts.length < 2) return [tooShort(exit, title)];
  const found: Problem[] = [];
  if (!isSpeed(exit.speed)) found.push(withoutSpeed(exit, title));
  if (net.taxis.length > 0 && !net.junctions.has(placeKey(lastOf(exit)))) found.push({ rule: 'exitend', piece: exit, text: title, at: lastOf(exit) });
  if (exit.runway === '') return [...found, { rule: 'runway', piece: exit, text: `${title} names no runway.` }];
  // Without an .sct there is nothing to compare with.
  if (runways.length === 0) return found;
  const landing = runwayOf(exit, runways);
  if (!landing) return [...found, { rule: 'runway', piece: exit, text: `${title}: no runway “${exit.runway}” here.` }];
  const side = sideOf(exit, landing.from, landing.to);
  if (side && exit.side.toUpperCase() !== side) {
    const text = `${title} says ${exit.side || 'nothing'} but leaves to the ${side.toLowerCase()}.`;
    found.push({ rule: 'side', piece: exit, text, fix: { label: `Change to ${side}`, run: (tx, doc) => setExit(tx, doc, exit, { side }) } });
  }
  const beside = Math.abs(alongRunway(landing.from, landing.to, exit.pts[0]).right);
  if (beside > CENTRELINE_METRES) found.push({ rule: 'start', piece: exit, text: `${title} starts ${metres(beside)} beside the centreline.` });
  return found;
}

function exitOrder(exits: readonly Exit[], runways: readonly Runway[]): Problem[] {
  const placed = exits.flatMap((exit) => {
    const landing = exit.pts.length > 1 ? runwayOf(exit, runways) : undefined;
    return landing ? [{ exit, group: `${landing.runway.id} ${exit.runway} ${exit.side}`, along: alongRunway(landing.from, landing.to, exit.pts[0]).along }] : [];
  });
  return [...Map.groupBy(placed, (p) => p.group).values()].flatMap((group) =>
    group.flatMap(({ exit, along }, i) => {
      const [furthest] = group.slice(0, i).sort((a, b) => b.along - a.along);
      if (!furthest || along >= furthest.along - SAME_EXIT_METRES) return [];
      const text = `Exit ${pieceTitle(exit)} is ${metres(furthest.along - along)} before ${furthest.exit.name}, but comes after it in the file.`;
      return [{ rule: 'exitorder' as const, piece: exit, text }];
    }),
  );
}
