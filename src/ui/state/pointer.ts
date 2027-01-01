import type { LatLon } from '../../core/geo/coords.ts';
import type { Taxi } from '../../core/sector/ese.ts';
import { Listeners } from './listeners.ts';

/** Where the pointer is on the map. It changes too often to update all windows with it. */
export class Pointer {
  /** With the lead-in line, if a new departure would stand at the end of one. */
  at: (LatLon & { leadIn?: Taxi }) | null = null;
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
