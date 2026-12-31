import { MILE } from '../../../core/geo/units.ts';
import type { MapShape, MapSymbol, PluginMaps } from '../../../core/plugins/maps.ts';
import { LINE_SECTIONS, type LineSection } from '../../../core/sector/sct.ts';
import { app } from '../../app.ts';
import type { PluginLayer } from '../../state/plugin.ts';
import type { Ctx, Point } from './canvas.ts';
import { fillRegion, pathOf, pixelOf, strokeSegments, writeLabels, type Pen } from './pen.ts';
import { setText } from './style.ts';

type Shape<Kind extends MapShape['t']> = Extract<MapShape, { t: Kind }>;

/** The maps of a plugin, each in the order of its file. */
export function drawPlugin(pen: Pen, layer: PluginLayer): void {
  const pixelsPerMile = MILE / app.view.metresPerPixel();
  const isZoomed = (limit: number) => (limit >= 0 ? pixelsPerMile >= limit : pixelsPerMile <= -limit);
  for (const shape of [...layer.shown.values()].flat()) if (shape.zoom.every(isZoomed)) drawShape(pen, layer.maps!.symbols, shape);
  pen.ctx.lineWidth = 1;
}

function drawShape(pen: Pen, symbols: PluginMaps['symbols'], shape: MapShape): void {
  pen.ctx.lineWidth = Math.max(1, shape.style.width);
  if (shape.t === 'area') return drawArea(pen, shape);
  if (shape.t === 'sector') return drawPartOfSector(pen, shape);
  const spot = pixelOf(pen, shape.at, 20);
  if (!spot) return;
  if (shape.t === 'text') writeText(pen.ctx, spot, shape);
  else drawSymbol(pen.ctx, spot, symbols.get(shape.symbol), shape.style.line, shape.style.fill);
}

function drawArea(pen: Pen, shape: Shape<'area'>): void {
  const { ctx } = pen;
  const { style } = shape;
  if (!pathOf(pen, shape)) return;
  if (shape.closed) ctx.closePath();
  if (shape.filled > 0) {
    ctx.fillStyle = shape.hatch === '' ? style.fill : hatched(ctx, shape.hatch, style.fill);
    ctx.globalAlpha = shape.filled;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (shape.outlined && style.width > 0) {
    ctx.strokeStyle = style.line;
    ctx.setLineDash(style.dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** Something of the sector file that a map refers to by its name. */
function drawPartOfSector(pen: Pen, { section, name, mono, style }: Shape<'sector'>): void {
  const { ctx, colorOf } = pen;
  const own = (fallback: string) => (color: string) => (mono ? fallback : colorOf(color, fallback));
  const [ese, sct] = [app.files.ese?.model, app.files.sct?.model];
  if (section === 'REGIONS') {
    const colorIn = own(style.fill);
    for (const region of sct?.regions ?? []) if (name === undefined || region.name === name) fillRegion(pen, region, colorIn(region.color));
  } else if (section === 'FREETEXT') {
    const labels = [...(ese?.labels ?? []), ...(sct?.labels ?? [])];
    writeLabels(pen, labels.filter((l) => l.group === name || `${l.group}\\${l.text}` === name), own(style.line));
  } else if (sct && section in LINE_SECTIONS) {
    const lines = section as LineSection;
    ctx.setLineDash(style.dash);
    strokeSegments(pen, name === undefined ? sct.segments(lines) : sct.group(lines, name), own(style.line));
    ctx.setLineDash([]);
  }
}

function writeText(ctx: Ctx, [x, y]: Point, { text, align, dx, dy, size, style }: Shape<'text'>): void {
  setText(ctx, align.includes('L') ? 'left' : align.includes('R') ? 'right' : 'center', Math.min(40, size));
  ctx.textBaseline = align.includes('T') ? 'top' : align.includes('B') ? 'bottom' : 'middle';
  ctx.fillStyle = style.line;
  ctx.fillText(text, x + dx, y + dy);
}

/** Without strokes, it is a small square. */
function drawSymbol(ctx: Ctx, [x, y]: Point, strokes: MapSymbol | undefined, line: string, inside: string): void {
  ctx.strokeStyle = line;
  ctx.lineWidth = 1;
  if (!strokes) return ctx.strokeRect(x - 2.5, y - 2.5, 5, 5);
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  // The lines go together at the end, so what has an inside is a path of its own.
  for (const { d, v } of strokes) {
    if (d === 'M') ctx.moveTo(v[0], v[1]);
    else if (d === 'L') ctx.lineTo(v[0], v[1]);
    else if (d === 'A' && !v[6]) ctx.stroke(arcOf(v));
    else fillShape(ctx, d === 'P' ? polygonOf(v) : d === 'A' ? arcOf(v) : rectangleOf(v), inside);
  }
  ctx.stroke();
  ctx.restore();
}

function fillShape(ctx: Ctx, path: Path2D, color: string): void {
  ctx.fillStyle = color;
  ctx.fill(path);
}

function polygonOf(v: readonly number[]): Path2D {
  const path = new Path2D();
  for (let i = 0; i + 1 < v.length; i += 2) path.lineTo(v[i], v[i + 1]);
  path.closePath();
  return path;
}

function rectangleOf([left, top, right, bottom]: readonly number[]): Path2D {
  const path = new Path2D();
  path.rect(left, top, right - left, bottom - top);
  return path;
}

/** The angles of an arc count against the clock, those of a canvas with it. */
function arcOf([x, y, rx, ry, start, end]: readonly number[]): Path2D {
  const path = new Path2D();
  path.ellipse(x, y, Math.abs(rx), Math.abs(ry), 0, (-start * Math.PI) / 180, (-end * Math.PI) / 180, true);
  return path;
}

const hatches = new Map<string, CanvasPattern>();

/** `kind` is one of the signs / \ X - | + that the lines look like. */
function hatched(ctx: Ctx, kind: string, color: string): CanvasPattern {
  const known = hatches.get(kind + color);
  if (known) return known;
  const pattern = ctx.createPattern(hatchTile(kind, color), 'repeat')!;
  hatches.set(kind + color, pattern);
  return pattern;
}

function hatchTile(kind: string, color: string): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 8;
  const ctx = tile.getContext('2d')!;
  const line = (x0: number, y0: number, x1: number, y1: number) => (ctx.moveTo(x0, y0), ctx.lineTo(x1, y1));
  ctx.strokeStyle = color;
  // The diagonals run past the corners, so that neighbouring tiles join up.
  if ('/X'.includes(kind)) for (const x of [-8, 0, 8]) line(x - 1, 9, x + 9, -1);
  if ('\\X'.includes(kind)) for (const x of [-8, 0, 8]) line(x - 1, -1, x + 9, 9);
  if ('-+'.includes(kind)) line(0, 4.5, 8, 4.5);
  if ('|+'.includes(kind)) line(4.5, 0, 4.5, 8);
  ctx.stroke();
  return tile;
}
