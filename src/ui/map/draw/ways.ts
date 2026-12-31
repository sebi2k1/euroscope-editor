import { between, distance, type LatLon } from '../../../core/geo/coords.ts';
import { MILE } from '../../../core/geo/units.ts';
import { runwayIn } from '../../../core/scenario/scenario.ts';
import type { Track } from '../../../core/simulation/track.ts';
import { app } from '../../app.ts';
import { direction } from '../../traffic/airport.ts';
import { wayOf, waysIn } from '../../traffic/ways.ts';
import { circle, fill, outlined, stroke, trace, type Ctx, type Point } from './canvas.ts';
import { ROLE_COLORS } from './planes.ts';
import type { Room } from './room.ts';
import { COLORS, setText } from './style.ts';

/** The last ten miles to every runway that is in use, with a mark for each of them. */
export function drawFinals(ctx: Ctx): void {
  ctx.strokeStyle = 'rgba(150,170,190,.5)';
  ctx.lineWidth = 1;
  for (const { runway } of app.scenarios.traffic!.ils) {
    const ends = direction(runway);
    if (ends) drawFinal(ctx, ends.from, ends.to);
  }
}

function drawFinal(ctx: Ctx, from: LatLon, to: LatLon): void {
  const [x, y] = app.view.toScreen(from);
  const [milesX, milesY] = app.view.toScreen(between(from, to, -MILE / (distance(from, to) || 1)));
  const [dx, dy] = [milesX - x, milesY - y];
  // Straight on the screen, so it needs only its two ends.
  ctx.setLineDash([9, 6]);
  trace(ctx, [[x, y], [x + 10 * dx, y + 10 * dy]]);
  ctx.stroke();
  ctx.setLineDash([]);
  const mile = Math.hypot(dx, dy);
  for (let n = 1; n <= 10; n++) {
    const isLong = n % 5 === 0;
    if (mile < 8 && !isLong) continue;
    const half = (isLong ? 7 : 3) / mile;
    const [cx, cy] = [x + n * dx, y + n * dy];
    trace(ctx, [[cx - half * dy, cy + half * dx], [cx + half * dy, cy - half * dx]]);
    ctx.stroke();
  }
}

/** Metres per pixel from which the ways in are shown. */
const WAYS_FROM = 6;

/** Thin lines where arrivals come in, so that one sees at a glance from where. */
export function drawWaysIn(ctx: Ctx): void {
  if (app.view.metresPerPixel() < WAYS_FROM) return;
  ctx.globalAlpha = 0.35;
  for (const way of waysIn().filter((w) => w.flights.length > 0)) {
    trace(ctx, wayOf(way).pts.map((p) => app.view.toScreen(p)));
    stroke(ctx, ROLE_COLORS.arrival, 1);
  }
  ctx.globalAlpha = 1;
}

/** Where something flies, with the names of the points on its way. */
export function drawWay(ctx: Ctx, line: readonly Point[], points: readonly { at: LatLon; name: string }[], room: Room, color = COLORS.snap): void {
  trace(ctx, line);
  stroke(ctx, 'rgba(8,10,13,.7)', 5);
  stroke(ctx, color, 2);
  setText(ctx, 'left');
  for (const { at, name } of points) {
    const [x, y] = app.view.toScreen(at);
    if (x < 0 || y < 0 || x > app.view.width || y > app.view.height) continue;
    circle(ctx, [x, y], 3);
    fill(ctx, color);
    const text = runwayIn(name) ? name.toUpperCase() : name;
    if (room.tryToTake({ x: x + 7, y: y - 15, w: ctx.measureText(text).width, h: 13 })) outlined(ctx, text, x + 7, y - 8, color);
  }
}

/** Samples of a track on the screen, without those that hardly move on it. */
export function lineOf({ samples }: Track, count = samples.length): Point[] {
  const line: Point[] = [];
  samples.slice(0, count).forEach((sample, i) => {
    const [x, y] = app.view.toScreen(sample);
    const last = line.at(-1);
    if (i === count - 1 || !last || Math.hypot(x - last[0], y - last[1]) > 2) line.push([x, y]);
  });
  return line;
}
