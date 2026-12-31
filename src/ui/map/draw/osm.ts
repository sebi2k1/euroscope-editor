import type { LatLon } from '../../../core/geo/coords.ts';
import type { Difference } from '../../../core/osm/difference.ts';
import type { OsmItem, OsmKind } from '../../../core/osm/items.ts';
import { app } from '../../app.ts';
import { strokes } from '../../icons.tsx';
import { SIGNS } from '../../osm-kinds.ts';
import { shapeOf } from '../shapes.ts';
import { overlaps } from '../view.ts';
import { circle, fill, halfway, outlined, pixelsAlong, stroke, trace, type Ctx, type Point } from './canvas.ts';
import { pathOf, type Pen } from './pen.ts';
import { COLORS, setText } from './style.ts';

/** Taxiways are bands of this width, so that one sees whether the network runs along their middle. */
const BAND_METRES = 14;

/** Metres per pixel up to which stands and holding points show, and names. */
const [STANDS_UP_TO, NAMES_UP_TO] = [6, 1.1];

export function drawOsm(pen: Pen): void {
  const { ctx } = pen;
  const items = app.osm.shown;
  if (items.length === 0) return;
  const scale = app.view.metresPerPixel();
  const of = (...kinds: OsmKind[]) => items.filter((i) => kinds.includes(i.kind));
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  ctx.strokeStyle = ctx.fillStyle = COLORS.osm;
  drawAreas(pen, items);
  drawBands(pen, of('taxiway'), Math.max(4, BAND_METRES / scale));
  if (scale <= STANDS_UP_TO) {
    traceLines(pen, of('stand', 'runway', 'holding'));
    ctx.stroke();
    for (const item of of('stand', 'holding')) if (isSeen(pen, item)) drawSpot(ctx, item);
  }
  if (app.layers.names && scale <= NAMES_UP_TO) writeNames(ctx, of('stand', 'taxiway').filter((i) => i.ref !== '' && isSeen(pen, i)));
  ctx.restore();
}

const isSeen = ({ box }: Pen, item: OsmItem): boolean => overlaps(shapeOf(item).box, box);

function drawAreas(pen: Pen, items: readonly OsmItem[]): void {
  const { ctx } = pen;
  ctx.lineWidth = 1;
  for (const item of items) {
    if (!item.closed || !pathOf(pen, item)) continue;
    ctx.closePath();
    ctx.globalAlpha = item.kind === 'building' ? 0.2 : 0.08;
    ctx.fill();
    ctx.globalAlpha = 0.55;
    ctx.stroke();
  }
}

function traceLines(pen: Pen, items: readonly OsmItem[]): void {
  pen.ctx.beginPath();
  for (const item of items) if (!item.closed) pathOf(pen, item, true);
}

function drawBands(pen: Pen, taxiways: readonly OsmItem[], width: number): void {
  const { ctx } = pen;
  traceLines(pen, taxiways);
  ctx.globalAlpha = 0.3;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** A dot at the end of a stand, and a diamond for a holding point that is a single place. */
function drawSpot(ctx: Ctx, { kind, pts }: OsmItem): void {
  const spot = app.view.toScreen(pts[pts.length - 1]);
  if (kind === 'stand') circle(ctx, spot, 3);
  else trace(ctx, pts.length === 1 ? diamondAt(spot) : []);
  ctx.fill();
}

const diamondAt = ([x, y]: Point): Point[] => [[x, y - 5], [x + 5, y], [x, y + 5], [x - 5, y]];

interface Name {
  x: number;
  y: number;
  w: number;
  text: string;
  isStand: boolean;
}

/** OpenStreetMap cuts one taxiway into many lines, so its name comes only once in a while. */
function writeNames(ctx: Ctx, items: readonly OsmItem[]): void {
  setText(ctx);
  ctx.globalAlpha = 1;
  const written: Name[] = [];
  const isInTheWay = (a: Name) => (b: Name) =>
    (Math.abs(b.x - a.x) < (b.w + a.w) / 2 && Math.abs(b.y - a.y) < 12) || (!a.isStand && b.text === a.text && Math.hypot(b.x - a.x, b.y - a.y) < 220);
  for (const name of items.map(nameOf)) {
    if (!name || written.some(isInTheWay(name))) continue;
    written.push(name);
    outlined(ctx, name.text, name.x, name.y, COLORS.osm);
  }
}

/** Names stand beside their lines, because those of the network are on them. Short taxiways have none. */
function nameOf({ kind, ref, pts }: OsmItem): Name | undefined {
  const path = pts.map((p) => app.view.toScreen(p));
  const isStand = kind === 'stand';
  const w = ref.length * 7;
  if (!isStand && pixelsAlong(path) < w + 10) return undefined;
  const [x, y] = isStand ? path[path.length - 1] : halfway(path);
  const [dx, dy] = isSteep(isStand ? path.slice(-2) : path) ? [w / 2 + 8, 0] : [0, 13];
  return { x: x + dx, y: y + dy, w, text: ref, isStand };
}

function isSteep(path: readonly Point[]): boolean {
  const [[ax, ay], [bx, by]] = path.length > 1 ? [path[0], path[path.length - 1]] : [[0, 0], [1, 0]];
  return Math.abs(bx - ax) <= Math.abs(by - ay);
}

/** Marks every difference. Where they are too many for their signs, the rest are dots. */
export function drawDifferences(ctx: Ctx): void {
  const signs: { at: Point; kind: Difference['kind'] }[] = [];
  const dots: Point[] = [];
  // What one can add or change comes first.
  for (const kind of Object.keys(SIGNS) as Difference['kind'][]) {
    for (const at of placesOf(kind)) {
      const isCovered = signs.some((s) => Math.hypot(s.at[0] - at[0], s.at[1] - at[1]) < 18);
      if (isCovered) dots.push(at);
      else signs.push({ at, kind });
    }
  }
  for (const at of dots) drawDisc(ctx, at, 4);
  for (const { at, kind } of signs) drawSign(ctx, at, kind);
}

/** Where the differences of a kind are on the screen. What has moved is marked where it was. */
function placesOf(kind: Difference['kind']): Point[] {
  const { width, height } = app.view;
  const paths = app.osm.differences.filter((d) => d.kind === kind).flatMap((d) => (kind === 'moved' ? d.paths.slice(0, 1) : d.paths));
  const middle = (pts: readonly LatLon[]) => halfway(pts.map((p) => app.view.toScreen(p)));
  return paths.map(middle).filter(([x, y]) => x > -20 && y > -20 && x < width + 20 && y < height + 20);
}

function drawDisc(ctx: Ctx, at: Point, radius: number): void {
  circle(ctx, at, radius);
  fill(ctx, COLORS.osm);
  stroke(ctx, COLORS.ink, 1.5);
}

function drawSign(ctx: Ctx, at: Point, kind: Difference['kind']): void {
  drawDisc(ctx, at, 9);
  ctx.save();
  ctx.translate(at[0] - 7, at[1] - 7);
  ctx.scale(0.7, 0.7);
  ctx.lineWidth = 2.6;
  ctx.stroke(new Path2D(strokes(SIGNS[kind])));
  ctx.restore();
}
