import { lineEnds } from '../../../core/sector/edit.ts';
import type { Label } from '../../../core/sector/ese.ts';
import { pieceTitle } from '../../../core/sector/names.ts';
import type { Segment } from '../../../core/sector/sct.ts';
import { app } from '../../app.ts';
import { sizeOf } from '../labels.ts';
import { handles, type Handle } from '../pointer/handles.ts';
import type { Hit } from '../pointer/hits.ts';
import { placeId, placeNow, type Now } from '../transient.ts';
import { arrow, circle, fill, outline, outlined, stroke, writeTag, type Ctx, type Point } from './canvas.ts';
import { isNamed, pathNow } from './network.ts';
import { COLORS, setText } from './style.ts';

/** What stands out: the object under the pointer, the selected ones, and those that a list lights up. */

const toScreen = (pts: readonly { lat: number; lon: number }[]): Point[] => pts.map((p) => app.view.toScreen(p));

export function drawHover(ctx: Ctx, now: Now): void {
  const { hover, moved } = now;
  if (!hover || moved.size > 0) return;
  if (hover.kind === 'label') return frame(ctx, app.view.toScreen(hover.label), hover.label, 3, 'rgba(255,255,255,.75)', 1);
  const shape = shapeUnder(hover, now);
  if (!shape) return;
  outline(ctx, shape.path, shape.isClosed);
  ctx.globalAlpha = 0.45;
  stroke(ctx, 'rgba(255,255,255,.75)', 5);
  ctx.globalAlpha = 1;
  // Close up, the names are on the map already.
  if (hover.kind === 'piece' && !isNamed()) writeTag(ctx, app.view, app.view.toScreen(hover.at), [pieceTitle(hover.piece)]);
}

/** Regions and runways are too large to light up under every movement, and aircraft are drawn in their own way. */
function shapeUnder(hover: Hit, now: Now): { path: Point[]; isClosed?: boolean } | undefined {
  if (hover.kind === 'piece') return { path: pathNow(hover.piece, now) };
  if (hover.kind === 'line') return { path: toScreen([hover.segment.a, hover.segment.b]) };
  if (hover.kind === 'osm') return { path: toScreen(hover.item.pts), isClosed: hover.item.closed };
  return undefined;
}

/** A frame around a text. */
function frame(ctx: Ctx, [x, y]: Point, label: Label, room: number, color: string, width: number): void {
  const { w, h } = sizeOf(label);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.strokeRect(x - w / 2 - room, y - h / 2 - room + 1, w + 2 * room, h + 2 * room - 2);
}

export function drawSelection(ctx: Ctx, now: Now): void {
  const { pieces, region, osm, runway, labels } = app.selected;
  for (const path of pieces.map((p) => pathNow(p, now))) {
    drawSelected(ctx, path);
    if (path.length > 1) arrow(ctx, path, COLORS.select);
  }
  if (region) drawSelected(ctx, pathNow(region, now), true);
  if (runway) drawSelected(ctx, toScreen(runway.ends));
  for (const { pts, closed } of osm) drawSelected(ctx, toScreen(pts), closed);
  for (const segment of segmentsToShow(now)) drawSelected(ctx, toScreen(endsNow(segment, now)));
  for (const label of labels) drawSelectedLabel(ctx, label, now);
  for (const handle of handles()) drawHandle(ctx, handle, now);
}

function drawSelected(ctx: Ctx, path: readonly Point[], isClosed = false): void {
  outline(ctx, path, isClosed);
  stroke(ctx, 'rgba(8,10,13,.85)', 6);
  stroke(ctx, COLORS.select, 2.6);
}

/** While a shared end is dragged, every line that hangs on it shows where it will be. */
function segmentsToShow({ moved }: Now): Iterable<Segment> {
  if (moved.size === 0) return app.selected.segments;
  const isMoving = (segment: Segment) => lineEnds(segment).some((end) => moved.has(placeId(end)));
  return new Set([...app.selected.segments, ...(app.files.sct?.model.segments('GEO').filter(isMoving) ?? [])]);
}

const endsNow = (segment: Segment, now: Now) => lineEnds(segment).map((end) => placeNow(now, end));

function drawSelectedLabel(ctx: Ctx, label: Label, now: Now): void {
  const at = app.view.toScreen(placeNow(now, { ...label, line: label.id }));
  frame(ctx, at, label, 4, COLORS.select, 1.5);
  if (!now.moved.has(placeId({ line: label.id }))) return;
  setText(ctx);
  outlined(ctx, label.text, ...at, COLORS.select);
}

function drawHandle(ctx: Ctx, { at, place, index }: Handle, { moved }: Now): void {
  if (!place) {
    if (moved.size === 0) drawDot(ctx, app.view.toScreen(at));
    return;
  }
  const now = moved.get(placeId(place));
  const isMarked = now !== undefined || (app.selection !== null && 'vertex' in app.selection && app.selection.vertex === index);
  const [x, y] = app.view.toScreen(now ?? at);
  ctx.beginPath();
  ctx.rect(x - 4.5, y - 4.5, 9, 9);
  fill(ctx, isMarked ? COLORS.mark : '#fff');
  stroke(ctx, COLORS.ink, 1.5);
}

function drawDot(ctx: Ctx, at: Point): void {
  circle(ctx, at, 3.2);
  fill(ctx, 'rgba(255,255,255,.35)');
  stroke(ctx, 'rgba(8,10,13,.7)', 1);
}

/** What a row of a list is about, while the pointer is on it. */
export function drawLit(ctx: Ctx): void {
  for (const pts of app.lit) {
    outline(ctx, toScreen(pts));
    stroke(ctx, 'rgba(8,10,13,.8)', 7);
    stroke(ctx, COLORS.mark, 3.5);
  }
}
