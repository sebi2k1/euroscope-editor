import type { Rules } from '../core/simulation/sequence.ts';
import { app } from './app.ts';
import type { OpenFile } from './state/files.ts';
import { Listeners } from './state/listeners.ts';

/** The clock of a scenario that is played on the map instead of being edited. */
class Player {
  /** How many times faster than in reality. */
  rate = 20;
  /** What arrivals need between them, and departures. */
  rules: Rules = { radar: 3, scheme: 'ICAO', between: 2 };
  /** Seconds from the beginning to the end, or 0 if there is nothing to play. What moves there is known elsewhere. */
  length: () => number = () => 0;

  #time = 0;
  #running = false;
  /** The scenario that plays. */
  #file: OpenFile | null = null;
  #last = 0;
  readonly #listeners = new Listeners();

  constructor() {
    // Another scenario, or the ground, begins without a clock. An edit can leave less to play, or nothing.
    app.onChange(() => {
      const end = this.time === null ? 0 : this.length();
      if (end === 0) this.#end();
      else this.#time = Math.min(this.#time, end);
    });
  }

  /** The second it is at, or null while the scenario is edited. */
  get time(): number | null {
    return this.#file !== null && this.#file === app.scenarios.current ? this.#time : null;
  }
  get running(): boolean {
    return this.#running && this.time !== null;
  }

  /** Called whenever the clock moves. */
  onTick(fn: () => void): () => void {
    return this.#listeners.add(fn);
  }

  /** New traffic is put where the others start, and not while they are somewhere else. */
  #begin(): void {
    this.#file = app.scenarios.current;
    if (app.tool === 'departure' || app.tool === 'arrival') app.setTool('select');
  }

  /** Goes on from there. At the end, it begins again. */
  start(): void {
    const at = this.time ?? 0;
    this.#begin();
    this.#time = at < this.length() ? at : 0;
    if (!this.#running) requestAnimationFrame(this.#step);
    this.#running = true;
    this.#last = performance.now();
    app.changed();
  }

  stop(): void {
    this.#running = false;
    app.changed();
  }

  setRate(rate: number): void {
    this.rate = rate;
    app.changed();
  }
  setRules(change: Partial<Rules>): void {
    this.rules = { ...this.rules, ...change };
    app.changed();
  }

  goTo(seconds: number): void {
    const begins = this.time === null;
    this.#begin();
    this.#time = Math.max(0, Math.min(this.length(), seconds));
    // Beginning to play changes more than the clock.
    if (begins) app.changed();
    this.#listeners.call();
  }

  /** Back to editing. */
  close(): void {
    if (this.time === null) return;
    this.#end();
    app.changed();
  }

  #end(): void {
    this.#file = null;
    this.#running = false;
  }

  #step = (now: number): void => {
    if (!this.running) return;
    // While the page is hidden, nothing moves.
    const passed = Math.max(0, Math.min(250, now - this.#last)) / 1000;
    this.#last = now;
    const end = this.length();
    this.#time = Math.min(end, this.#time + passed * this.rate);
    this.#listeners.call();
    if (this.#time < end) return void requestAnimationFrame(this.#step);
    this.#running = false;
    app.changed();
  };
}

export const player = new Player();
