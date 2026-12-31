import { setText } from './style.ts';

/** Drawing with pixels of the screen. */

export type Ctx = CanvasRenderingContext2D;
export type Point = [x: number, y: number];

export function trace(ctx: Ctx, path: readonly Point[], closed = false): void {
  ctx.beginPath();
  for (const [x, y] of path) ctx.lineTo(x, y);
  if (closed) ctx.closePath();
}

export function circle(ctx: Ctx, [x, y]: Point, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
}

/** Makes a line or an area the current path, or a ring around a single place. */
export function outline(ctx: Ctx, path: readonly Point[], closed = false): void {
  if (path.length === 1) circle(ctx, path[0], 13);
  else trace(ctx, path, closed);
}

export function stroke(ctx: Ctx, color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

export function fill(ctx: Ctx, color: string): void {
  ctx.fillStyle = color;
  ctx.fill();
}

export const pixelsAlong = (path: readonly Point[]): number => path.reduce((sum, [x, y], i) => (i === 0 ? 0 : sum + Math.hypot(x - path[i - 1][0], y - path[i - 1][1])), 0);

/** The point in the middle of a line. */
export function halfway(path: readonly Point[]): Point {
  let left = pixelsAlong(path) / 2;
  for (let i = 1; i < path.length; i++) {
    const [[ax, ay], [bx, by]] = [path[i - 1], path[i]];
    const length = Math.hypot(bx - ax, by - ay);
    if (length >= left) return [ax + ((bx - ax) * left) / (length || 1), ay + ((by - ay) * left) / (length || 1)];
    left -= length;
  }
  return path[path.length - 1];
}

/** A text with a dark edge, for any background. */
export function outlined(ctx: Ctx, text: string, x: number, y: number, color: string): void {
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(8,10,13,.85)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/** An arrowhead at the end of a line. */
export function arrow(ctx: Ctx, path: readonly Point[], color: string): void {
  const [[px, py], [x, y]] = path.slice(-2);
  const turn = Math.atan2(y - py, x - px);
  const corner = (angle: number): Point => [x - 9 * Math.cos(turn + angle), y - 9 * Math.sin(turn + angle)];
  trace(ctx, [[x, y], corner(-0.42), corner(0.42)], true);
  fill(ctx, color);
}

const TAG_LINE = 14;

/** A small sign next to a place, like the one at the end of EuroScope's distance line. It stays inside the map. */
export function writeTag(ctx: Ctx, { width, height }: { width: number; height: number }, [x, y]: Point, lines: readonly string[], onLeft = false): void {
  setText(ctx, 'left');
  const w = Math.max(...lines.map((line) => ctx.measureText(line).width)) + 10;
  const h = lines.length * TAG_LINE + 4;
  const left = (onLeft && x > w + 16) || x + 16 + w > width ? x - 16 - w : x + 16;
  const top = Math.min(y + 12, height - h - 2);
  ctx.fillStyle = 'rgba(11,12,14,.88)';
  ctx.fillRect(left, top, w, h);
  ctx.strokeStyle = '#7d9a94';
  ctx.lineWidth = 1;
  ctx.strokeRect(left + 0.5, top + 0.5, w - 1, h - 1);
  ctx.fillStyle = '#fff';
  lines.forEach((line, i) => ctx.fillText(line, left + 5, top + 10 + i * TAG_LINE));
}
