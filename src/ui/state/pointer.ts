import type { LatLon } from '../../core/geo/coords.ts';
import { Listeners } from './listeners.ts';

/** Where the pointer is on the map, for the status line. It changes too often to update all windows with it. */
export class Pointer {
  at: LatLon | null = null;
  /** What is under it, in words. */
  hover = '';
  /** How many points are drawn so far. */
  drawing = 0;
  readonly #listeners = new Listeners();

  onChange(fn: () => void): () => void {
    return this.#listeners.add(fn);
  }

  set(change: Partial<Pick<Pointer, 'at' | 'hover' | 'drawing'>> = {}): void {
    Object.assign(this, change);
    this.#listeners.call();
  }
}
