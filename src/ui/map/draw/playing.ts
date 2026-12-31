import { distance } from '../../../core/geo/coords.ts';
import { MILE } from '../../../core/geo/units.ts';
import type { Plane } from '../../../core/scenario/scenario.ts';
import { isTooClose } from '../../../core/simulation/sequence.ts';
import { metresToGo, sampleAt, type Sample } from '../../../core/simulation/track.ts';
import { app } from '../../app.ts';
import { roleOf } from '../../traffic/planes.ts';
import { playback, type Shown } from '../../traffic/playing.ts';
import { circle, fill, stroke, trace, type Ctx, type Point } from './canvas.ts';
import { ROLE_COLORS } from './planes.ts';
import { areaAround, type Room } from './room.ts';
import { COLORS, setText } from './style.ts';
import { lineOf } from './ways.ts';

/** What has become of the traffic while the scenario plays. */

/** Seconds from one of the dots behind an aircraft to the next. */
const DOT_SECONDS = 10;

/** Where departures have been, and dots behind the others. */
export function drawTrails(ctx: Ctx, all: readonly Shown[], time: number): void {
  for (const { plane, sample } of all) {
    if (!sample) continue;
    if (playback().takeOffs.has(plane.id)) drawFlown(ctx, plane, sample);
    else drawDots(ctx, plane, time);
  }
  ctx.globalAlpha = 1;
}

function drawFlown(ctx: Ctx, plane: Plane, now: Sample): void {
  const track = playback().tracks.get(plane.id)!;
  const flown = track.samples.findIndex((s) => s.flown >= now.flown);
  trace(ctx, [...lineOf(track, Math.max(1, flown)), app.view.toScreen(now)]);
  ctx.globalAlpha = 0.7;
  stroke(ctx, ROLE_COLORS[roleOf(plane)], 1.5);
}

function drawDots(ctx: Ctx, plane: Plane, time: number): void {
  const track = playback().tracks.get(plane.id)!;
  for (let n = 1; n <= 5; n++) {
    const before = sampleAt(track, time - n * DOT_SECONDS);
    if (!before) return;
    ctx.globalAlpha = 0.8 - n * 0.13;
    circle(ctx, app.view.toScreen(before), 1.6);
    fill(ctx, ROLE_COLORS[roleOf(plane)]);
  }
}

/** The miles between two arrivals show once the second one has less than these to go, or if it is less than these behind on the same way. */
const SHOW_MILES = 25;

/** Lines between arrivals and the ones ahead of them, with the miles in between. */
export function drawGaps(ctx: Ctx, all: readonly Shown[], time: number, room: Room): void {
  const samples = new Map(all.map((s) => [s.plane, s.sample]));
  setText(ctx);
  for (const { plane, gap } of [...playback().arrivals.values()].flat()) {
    const [own, ahead] = [samples.get(plane), gap && samples.get(gap.ahead)];
    if (!gap || !own || !ahead) continue;
    const miles = milesBetween(plane, own, gap.ahead, ahead, time);
    if (miles !== undefined) drawGap(ctx, app.view.toScreen(ahead), app.view.toScreen(own), miles, isTooClose(gap), room);
  }
}

/** Undefined while nobody needs to know. Once the one ahead has landed, the miles are what they reached. */
function milesBetween(plane: Plane, own: Sample, first: Plane, ahead: Sample, time: number): number | undefined {
  const { tracks } = playback();
  const [track, trackAhead] = [tracks.get(plane.id)!, tracks.get(first.id)!];
  if (time > (trackAhead.arrival ?? Infinity) + 1) return undefined;
  const [toGo, toGoAhead] = [metresToGo(track, time)! / MILE, metresToGo(trackAhead, time)! / MILE];
  const miles = toGo - toGoAhead;
  const isOnSameWay = miles < SHOW_MILES && distance(ahead, own) <= miles * MILE * 1.02;
  return toGo <= SHOW_MILES || isOnSameWay ? miles : undefined;
}

function drawGap(ctx: Ctx, a: Point, b: Point, miles: number, isClose: boolean, room: Room): void {
  trace(ctx, [a, b]);
  stroke(ctx, isClose ? COLORS.bad : COLORS.muted, isClose ? 2 : 1);
  const text = miles.toFixed(1);
  const w = ctx.measureText(text).width + 6;
  if (Math.hypot(a[0] - b[0], a[1] - b[1]) < w + 16) return;
  const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const area = areaAround(middle, w, 14);
  ctx.fillStyle = COLORS.ink;
  ctx.fillRect(area.x, area.y, area.w, area.h);
  ctx.fillStyle = isClose ? COLORS.bad : '#fff';
  ctx.fillText(text, ...middle);
  room.take(area);
}
