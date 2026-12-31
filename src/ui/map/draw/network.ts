import { placeKey } from '../../../core/geo/coords.ts';
import { purposeOf, type Piece } from '../../../core/sector/ese.ts';
import { firstOf, lastOf } from '../../../core/sector/network.ts';
import { app } from '../../app.ts';
import { shapeOf } from '../shapes.ts';
import { placeNow, type Now } from '../transient.ts';
import { overlaps } from '../view.ts';
import { arrow, circle, fill, halfway, outlined, pixelsAlong, stroke, type Ctx, type Point } from './canvas.ts';
import { areaAround, Room } from './room.ts';
import { COLORS, setText } from './style.ts';

/** Metres per pixel up to which lines have a dark edge, ends have their dots, and names show. */
const [EDGE_UP_TO, DOTS_UP_TO, NAMES_UP_TO] = [6, 1.6, 1.1];

/** A piece with its points on the screen. */
interface Drawn {
  piece: Piece;
  path: Point[];
}

export const isNamed = (): boolean => app.layers.names && app.view.metresPerPixel() <= NAMES_UP_TO;

export function drawNetwork(ctx: Ctx, now: Now): void {
  if (!app.layers.network || !app.files.ese) return;
  const box = app.view.box(30);
  const seen = app.files.ese.model.pieces.filter((p) => p.pts.length > 0 && (now.moved.size > 0 || overlaps(shapeOf(p).box, box)));
  const drawn = seen.map((piece) => ({ piece, path: pathNow(piece, now) }));
  // With a scenario, the traffic comes first.
  ctx.globalAlpha = app.scenarios.current ? 0.5 : 1;
  drawLines(ctx, drawn);
  if (app.view.metresPerPixel() < DOTS_UP_TO) {
    drawEnds(ctx, drawn);
    for (const { piece, path } of drawn) if (piece.kind === 'exit' && path.length > 1) arrow(ctx, path, COLORS.exit);
  }
  if (isNamed()) writeNames(ctx, drawn);
  ctx.globalAlpha = 1;
}

/** Where the points of an object are on the screen, the dragged ones where they are now. */
export const pathNow = ({ pts }: { pts: Piece['pts'] }, now: Now): Point[] => pts.map((p) => app.view.toScreen(placeNow(now, p)));

const colorOf = (piece: Piece): string => COLORS[purposeOf(piece)];

function drawLines(ctx: Ctx, drawn: readonly Drawn[]): void {
  const scale = app.view.metresPerPixel();
  const width = scale < 3 ? 2.2 : 1.7;
  if (scale < EDGE_UP_TO) strokeAll(ctx, drawn, COLORS.casing, width + 2.4);
  for (const purpose of ['taxi', 'vehicle', 'end', 'exit'] as const) {
    ctx.setLineDash(purpose === 'vehicle' ? [6, 4] : []);
    strokeAll(ctx, drawn.filter(({ piece }) => purposeOf(piece) === purpose), COLORS[purpose], width);
  }
  ctx.setLineDash([]);
}

function strokeAll(ctx: Ctx, drawn: readonly Drawn[], color: string, width: number): void {
  ctx.beginPath();
  for (const { path } of drawn) {
    ctx.moveTo(...path[0]);
    for (const point of path) ctx.lineTo(...point);
  }
  stroke(ctx, color, width);
}

function drawEnds(ctx: Ctx, drawn: readonly Drawn[]): void {
  const seen = new Set<string>();
  for (const { piece, path } of drawn) {
    if (piece.kind === 'exit' || path.length < 2) continue;
    const [first, last] = [firstOf(piece), lastOf(piece)];
    for (const [end, at] of [[first, path[0]], [last, path[path.length - 1]]] as const) {
      const key = placeKey(end);
      if (!seen.has(key)) drawEnd(ctx, at, isJoined(key), piece.end !== '' && end === last);
      seen.add(key);
    }
  }
}

const isJoined = (key: string): boolean => (app.airports.here?.network.junctions.get(key)?.ends.length ?? 1) > 1;

/** A dot where pieces join, and a ring where nothing else connects. */
function drawEnd(ctx: Ctx, at: Point, joined: boolean, named: boolean): void {
  circle(ctx, at, joined ? 2.6 : 3.4);
  fill(ctx, joined ? COLORS.taxi : named ? COLORS.end : COLORS.ink);
  stroke(ctx, joined || named ? COLORS.casing : COLORS.taxi, 1.2);
}

function writeNames(ctx: Ctx, drawn: readonly Drawn[]): void {
  setText(ctx);
  const room = new Room();
  const write = (text: string, at: Point, color: string) => {
    if (room.tryToTake(areaAround(at, text.length * 7, 12))) outlined(ctx, text, ...at, color);
  };
  for (const { piece, path } of drawn) if (piece.kind === 'taxi' && piece.end !== '') write(piece.end, beyond(path), COLORS.end);
  for (const { piece, path } of drawn) {
    const text = piece.kind === 'exit' ? `${piece.name} (${piece.runway})` : piece.name;
    if (piece.name !== '' && pixelsAlong(path) >= text.length * 7 + 26) write(text, halfway(path), colorOf(piece));
  }
}

/** The place for a name beyond the end of a line. */
function beyond(path: readonly Point[]): Point {
  const [x, y] = path[path.length - 1];
  const [px, py] = path[path.length - 2] ?? [x, y - 1];
  const length = Math.hypot(x - px, y - py) || 1;
  return [x + ((x - px) / length) * 14, y + ((y - py) / length) * 12];
}
