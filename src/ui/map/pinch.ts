import { app } from '../app.ts';
import type { Point } from './draw/canvas.ts';

/** The fingers on the map. Two of them move and zoom it. */
export class Pinch {
  readonly #fingers = new Map<number, Point>();

  /** Whether more than one finger is down. */
  get isActive(): boolean {
    return this.#fingers.size > 1;
  }

  put(finger: number, at: Point): void {
    this.#fingers.set(finger, at);
  }

  lift(finger: number): void {
    this.#fingers.delete(finger);
  }

  move(finger: number, to: Point): void {
    const from = this.#fingers.get(finger);
    if (!from) return;
    this.#fingers.set(finger, to);
    if (this.#fingers.size !== 2) return;
    const [other] = [...this.#fingers].flatMap(([id, at]) => (id === finger ? [] : [at]));
    const spread = ([x, y]: Point) => Math.hypot(x - other[0], y - other[1]) || 1;
    app.view.pan((to[0] - from[0]) / 2, (to[1] - from[1]) / 2);
    app.view.zoomAt((to[0] + other[0]) / 2, (to[1] + other[1]) / 2, spread(to) / spread(from));
    app.redraw();
  }
}
