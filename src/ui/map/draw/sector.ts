import { app } from '../../app.ts';
import { circle, trace, type Point } from './canvas.ts';
import { cssOf, fillRegion, pixelOf, strokeSegments, writeLabels, type Pen } from './pen.ts';
import { setText } from './style.ts';

/** The parts of the sector file. */

/** For regions whose colour name has no #define. What EuroScope does with them isn't documented. */
const UNDEFINED_FILL = '#3a3f47';

const defaultOf = (item: string, fallback: string): string => cssOf(app.look.defaultColor(item)) ?? fallback;

export function drawRegions(pen: Pen): void {
  for (const region of app.layers.drawing.regions) fillRegion(pen, region, pen.colorOf(region.color, UNDEFINED_FILL));
}

export function drawLines(pen: Pen): void {
  const color = defaultOf('geo:line', '#8d949e');
  pen.ctx.lineWidth = 1;
  for (const { list } of app.layers.drawing.segments) strokeSegments(pen, list, (name) => pen.colorOf(name, color));
}

export function drawRunways({ ctx }: Pen): void {
  ctx.strokeStyle = defaultOf('runways:centerline', 'rgba(255,255,255,.75)');
  ctx.beginPath();
  for (const { ends } of app.layers.drawing.runways) {
    ctx.moveTo(...app.view.toScreen(ends[0]));
    ctx.lineTo(...app.view.toScreen(ends[1]));
  }
  ctx.stroke();
}

/** Fixes are triangles, all others circles. */
export function drawPoints(pen: Pen): void {
  const { ctx } = pen;
  setText(ctx, 'center', 10);
  ctx.strokeStyle = ctx.fillStyle = '#8fa1b5';
  for (const point of app.layers.drawing.points) {
    const spot = pixelOf(pen, point, 0);
    if (!spot) continue;
    if (point.type === 'Fixes') trace(ctx, triangleAt(spot), true);
    else circle(ctx, spot, 4);
    ctx.stroke();
    ctx.fillText(point.name, spot[0], spot[1] + 11);
  }
}

const triangleAt = ([x, y]: Point): Point[] => [[x, y - 4], [x + 4, y + 3], [x - 4, y + 3]];

export function drawLabels(pen: Pen): void {
  const color = defaultOf('other:freetext', '#a7adb5');
  writeLabels(pen, app.layers.drawing.labels, (name) => pen.colorOf(name, color));
}
