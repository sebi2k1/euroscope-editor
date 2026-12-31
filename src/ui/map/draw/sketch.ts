import { bearing, distance, type LatLon } from '../../../core/geo/coords.ts';
import { pathLength } from '../../../core/geo/path.ts';
import { app } from '../../app.ts';
import { farAway, heading } from '../../format.ts';
import type { Snap } from '../pointer/snap.ts';
import type { Frame, Now } from '../transient.ts';
import { circle, fill, outlined, stroke, trace, writeTag, type Ctx, type Point } from './canvas.ts';
import { COLORS, setText } from './style.ts';

/** What is being drawn, measured or framed. */
export function drawSketch(ctx: Ctx, { drawn, cursor, snap, frame }: Now): void {
  const pts = [...drawn, ...(drawn.length > 0 && cursor ? [cursor] : [])];
  if (pts.length > 0) {
    drawPath(ctx, pts.map((p) => app.view.toScreen(p)), drawn.length, snap !== null);
    if (pts.length > 1) writeLength(ctx, pts);
  }
  if (snap) drawSnap(ctx, snap);
  if (frame) drawFrame(ctx, frame);
}

function drawPath(ctx: Ctx, path: readonly Point[], fixed: number, isJoining: boolean): void {
  const isArea = app.tool === 'area';
  trace(ctx, path, isArea && path.length > 2);
  if (isArea) fill(ctx, 'rgba(255,255,255,.14)');
  stroke(ctx, 'rgba(8,10,13,.8)', 4.5);
  if (app.tool === 'measure') ctx.setLineDash([5, 4]);
  stroke(ctx, isJoining ? COLORS.snap : COLORS.select, 2);
  ctx.setLineDash([]);
  ctx.fillStyle = COLORS.select;
  for (const [x, y] of path.slice(0, fixed)) ctx.fillRect(x - 3.5, y - 3.5, 7, 7);
}

/** Direction and length of the last stretch, and the sum of all. */
function writeLength(ctx: Ctx, pts: readonly LatLon[]): void {
  const [from, to] = pts.slice(-2);
  const [a, b] = [app.view.toScreen(from), app.view.toScreen(to)];
  const lines = [`${heading(bearing(from, to))}° ${farAway(distance(from, to))}`, ...(pts.length > 2 ? [`  Σ  ${farAway(pathLength(pts))}`] : [])];
  // On the far side of the pointer, so that it doesn't cover the line.
  writeTag(ctx, app.view, b, lines, b[0] < a[0]);
}

function drawSnap(ctx: Ctx, { at, label, through }: Snap): void {
  const [x, y] = app.view.toScreen(at);
  circle(ctx, [x, y], 8);
  stroke(ctx, COLORS.snap, 2);
  if (label === '') return;
  setText(ctx, 'left');
  outlined(ctx, through ? `splits ${label}` : label, x + 13, y - 12, COLORS.snap);
}

function drawFrame(ctx: Ctx, [x0, y0, x1, y1]: Frame): void {
  ctx.fillStyle = 'rgba(255,128,64,.12)';
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.strokeStyle = COLORS.mark;
  ctx.lineWidth = 1;
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
}
