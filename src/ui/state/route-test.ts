import { findRoute, type Route } from '../../core/sector/route.ts';
import type { Airports } from './airports.ts';
import { Cache } from './cache.ts';

export type RouteEnd = 'from' | 'to';

/** Tries out how one gets from one place of the ground network to another. */
export class RouteTest {
  /** The two places, by the keys of their junctions. */
  from: string | null = null;
  to: string | null = null;
  /** The usage flag of who is on the way. */
  vehicle = 1;
  /** The one that is being chosen on the map. */
  picking: RouteEnd | null = null;
  readonly #airports: Airports;
  readonly #cache = new Cache();

  constructor(airports: Airports) {
    this.#airports = airports;
  }

  clear(): void {
    this.from = this.to = null;
  }

  /** Takes a place chosen on the map. After the start comes the end. Null stops choosing. */
  pick(key: string | null): void {
    const { picking } = this;
    if (picking && key) this[picking] = key;
    this.picking = picking === 'from' && key && !this.to ? 'to' : null;
  }

  /** The shortest way, or null if there is none. */
  get result(): Route | null {
    const { from, to, vehicle } = this;
    const { here } = this.#airports;
    if (!from || !to || !here) return null;
    return this.#cache.get('route', [here, from, to, vehicle], () => findRoute(here.network, from, to, vehicle));
  }
}
