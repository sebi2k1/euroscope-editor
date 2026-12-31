import type { LatLon } from '../../../core/geo/coords.ts';
import { colorToCss } from '../../../core/sector/colors.ts';
import type { Label } from '../../../core/sector/ese.ts';
import type { Segment } from '../../../core/sector/sct.ts';
import { app } from '../../app.ts';
import { batchesOf, shapeOf } from '../shapes.ts';
import { overlaps, type Box, type View } from '../view.ts';
import { fill, type Ctx } from './canvas.ts';
import { setText } from './style.ts';

/** What every part of the sector file and the plugins needs for drawing. */
export interface Pen {
  ctx: Ctx;
  matrix: ReturnType<View['matrix']>;
  /** The visible part of the world. */
  box: Box;
  /** Colour of a name in the .sct file, or the other one if there is no such name. */
  colorOf(name: string, fallback: string): string;
}

export function penFor(ctx: Ctx): Pen {
  const known = new Map<string, string | undefined>();
  const colorOf = (name: string, fallback: string) => {
    if (!known.has(name)) known.set(name, name === '' ? undefined : cssOf(app.files.sct?.model.color(name)));
    return known.get(name) ?? fallback;
  };
  return { ctx, matrix: app.view.matrix(), box: app.view.box(4), colorOf };
}

export const cssOf = (color: number | undefined): string | undefined => (color === undefined ? undefined : colorToCss(color));

/** Makes a shape the current path, or adds it to the one there is. False if it isn't in view. */
export function pathOf({ ctx, matrix: [a, b, c, d, e, f], box }: Pen, item: { pts: readonly LatLon[] }, add = false): boolean {
  const shape = shapeOf(item);
  if (!overlaps(shape.box, box)) return false;
  if (!add) ctx.beginPath();
  for (let i = 0; i < shape.xs.length; i++) {
    const [x, y] = [a * shape.xs[i] + b * shape.ys[i] + c, d * shape.xs[i] + e * shape.ys[i] + f];
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  return true;
}

export function fillRegion(pen: Pen, region: { pts: readonly LatLon[] }, color: string): void {
  if (pathOf(pen, region)) fill(pen.ctx, color);
}

export function strokeSegments({ ctx, matrix: [a, b, c, d, e, f], box }: Pen, segments: readonly Segment[], colorOf: (name: string) => string): void {
  if (segments.length === 0) return;
  for (const { color, coords } of batchesOf(segments)) {
    ctx.beginPath();
    for (let i = 0; i < coords.length; i += 4) {
      const [x1, y1, x2, y2] = [coords[i], coords[i + 1], coords[i + 2], coords[i + 3]];
      if ((x1 < box.x0 && x2 < box.x0) || (x1 > box.x1 && x2 > box.x1) || (y1 < box.y0 && y2 < box.y0) || (y1 > box.y1 && y2 > box.y1)) continue;
      ctx.moveTo(a * x1 + b * y1 + c, d * x1 + e * y1 + f);
      ctx.lineTo(a * x2 + b * y2 + c, d * x2 + e * y2 + f);
    }
    ctx.strokeStyle = colorOf(color);
    ctx.stroke();
  }
}

/** Where a place is on the screen, or undefined if it is further outside than the margin at the top and the bottom. */
export function pixelOf({ box }: Pen, at: LatLon, margin: number): [x: number, y: number] | undefined {
  if (at.lon < box.x0 || at.lon > box.x1) return undefined;
  const [x, y] = app.view.toScreen(at);
  return y < -margin || y > app.view.height + margin ? undefined : [x, y];
}

export function writeLabels(pen: Pen, labels: readonly Label[], colorOf: (name: string) => string): void {
  const { ctx } = pen;
  setText(ctx);
  for (const label of labels) {
    const spot = pixelOf(pen, label, 10);
    if (!spot) continue;
    ctx.fillStyle = colorOf(label.color);
    ctx.fillText(label.text, ...spot);
  }
}
