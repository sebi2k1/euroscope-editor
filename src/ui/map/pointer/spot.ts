import { nearestToOrigin, type LatLon } from '../../../core/geo/coords.ts';
import { app } from '../../app.ts';
import type { Shape } from '../shapes.ts';
import { overlaps, type Box } from '../view.ts';

/** A place on the screen, and what is within some pixels of it. */
export interface Spot {
  x: number;
  y: number;
  at: LatLon;
  /** The same in world coordinates, with the reach and the box around it. */
  world: readonly [x: number, y: number];
  reach: number;
  box: Box;
  /** The reach in metres. */
  metres: number;
}

export function spotAt(x: number, y: number, pixels: number): Spot {
  const { view } = app;
  const [wx, wy] = view.toWorld(x, y);
  const reach = pixels / view.scale;
  const box = { x0: wx - reach, y0: wy - reach, x1: wx + reach, y1: wy + reach };
  return { x, y, at: view.toLatLon(x, y), world: [wx, wy], reach, box, metres: pixels * view.metresPerPixel() };
}

export const isNear = ({ box }: Shape, spot: Spot): boolean => overlaps(box, spot.box);

/** How far a line between two places of the world is from a spot. */
export const awayFrom = ({ world: [x, y] }: Spot, ax: number, ay: number, bx: number, by: number): number => nearestToOrigin(ax - x, ay - y, bx - ax, by - ay).metres;

/** The stretch of a line that is in reach and closest to the spot. A single place has one stretch without length. */
export function nearestStretch(shape: Shape, spot: Spot): { index: number; away: number } | undefined {
  if (!isNear(shape, spot)) return undefined;
  const { xs, ys } = shape;
  const last = xs.length - 1;
  let nearest = { index: 0, away: Infinity };
  for (let index = 0; index < Math.max(1, last); index++) {
    const next = Math.min(index + 1, last);
    const away = awayFrom(spot, xs[index], ys[index], xs[next], ys[next]);
    if (away < nearest.away) nearest = { index, away };
  }
  return nearest.away <= spot.reach ? nearest : undefined;
}

export function isInside({ box, xs, ys }: Shape, { world: [x, y] }: Spot): boolean {
  if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) return false;
  let isOdd = false;
  for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) {
    if (ys[i] > y !== ys[j] > y && x < ((xs[j] - xs[i]) * (y - ys[i])) / (ys[j] - ys[i]) + xs[i]) isOdd = !isOdd;
  }
  return isOdd;
}
