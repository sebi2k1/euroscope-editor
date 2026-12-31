import type { LatLon } from '../../../core/geo/coords.ts';
import type { Plane } from '../../../core/scenario/scenario.ts';
import { app } from '../../app.ts';
import { player } from '../../player.ts';
import { onGround } from '../../traffic/planes.ts';
import { shown } from '../../traffic/playing.ts';
import type { Point } from '../draw/canvas.ts';
import { taggedAt } from '../draw/tags.ts';
import type { Frame } from '../transient.ts';

/** The aircraft of a scenario under the pointer. */

const REACH_PX = 11;
const DOT_PX = 34;
const RADIANS = Math.PI / 180;

/** While the scenario plays, nothing can be dragged. */
export const isEditable = (): boolean => app.scenarios.missingLayout === null && player.time === null;

/** By symbol or else by tag, the nearest first. */
export function planesAt(x: number, y: number): Plane[] {
  const near = shown()
    .map(({ plane, at }) => ({ plane, away: pixelsTo(at, x, y) }))
    .filter(({ away }) => away <= REACH_PX)
    .sort((a, b) => a.away - b.away || a.plane.start - b.plane.start);
  const tagged = near.length === 0 ? taggedAt(x, y) : undefined;
  return tagged ? [tagged] : near.map(({ plane }) => plane);
}

function pixelsTo(at: LatLon, x: number, y: number): number {
  const [px, py] = app.view.toScreen(at);
  return Math.hypot(px - x, py - y);
}

export const planesIn = (frame: Frame): Plane[] => shown().filter(({ at }) => isInFrame(frame, at)).map(({ plane }) => plane);

export function isInFrame([x0, y0, x1, y1]: Frame, at: LatLon): boolean {
  const isBetween = (value: number, a: number, b: number) => value >= Math.min(a, b) && value <= Math.max(a, b);
  const [x, y] = app.view.toScreen(at);
  return isBetween(x, x0, x1) && isBetween(y, y0, y1);
}

/** The dot that turns the selected aircraft. In the air EuroScope turns it by itself. */
export function turningDot(): { plane: Plane; at: Point } | null {
  const [plane, another] = app.selected.planes;
  if (!plane || another || !isEditable() || !onGround(plane)) return null;
  const [x, y] = app.view.toScreen(plane);
  const angle = (plane.heading + app.view.rotation) * RADIANS;
  return { plane, at: [x + DOT_PX * Math.sin(angle), y - DOT_PX * Math.cos(angle)] };
}

export function isOnTurningDot(x: number, y: number): boolean {
  const dot = turningDot();
  return dot !== null && Math.hypot(dot.at[0] - x, dot.at[1] - y) < REACH_PX;
}

/** The direction from a place on the map to the pointer, as a heading in whole degrees. */
export function headingTo(from: LatLon, x: number, y: number): number {
  const [px, py] = app.view.toScreen(from);
  const heading = Math.atan2(x - px, py - y) / RADIANS - app.view.rotation;
  return (Math.round(heading) + 720) % 360;
}
