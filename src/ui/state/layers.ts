import { distance } from '../../core/geo/coords.ts';
import type { Shown } from '../../core/screens/edit.ts';
import { differenceTo, drawingOf, layersOf, type Drawing, type Layer, type LayerType } from '../../core/screens/layers.ts';
import type { Airports } from './airports.ts';
import { Cache, revisionOf } from './cache.ts';
import type { Files } from './files.ts';
import type { Screens } from './screens.ts';

/** Things this far from the airport count as belonging to it. */
const NEAR_METRES = 7000;

/** What of the sector file is on the map. */
export class Layers {
  /** The ground network, and names on the map. */
  network = true;
  names = true;
  /** Lists all layers, not only those near the airport. */
  everywhere = false;
  #visible: ReadonlySet<string> = new Set();
  readonly #files: Files;
  readonly #airports: Airports;
  readonly #screens: Screens;
  readonly #cache = new Cache();

  constructor(files: Files, airports: Airports, screens: Screens) {
    this.#files = files;
    this.#airports = airports;
    this.#screens = screens;
  }

  /** The keys of the layers that are on. */
  get visible(): ReadonlySet<string> {
    return this.#visible;
  }

  show(keys: Iterable<string>): void {
    this.showOnly([...this.#visible, ...keys]);
  }

  hide(keys: Iterable<string>): void {
    this.#visible = this.#visible.difference(new Set(keys));
  }

  showOnly(keys: Iterable<string>): void {
    this.#visible = new Set(keys);
  }

  get #revision(): string {
    return `${revisionOf(this.#files.sct)}|${revisionOf(this.#files.ese, 'FREETEXT')}`;
  }

  get all(): LayerType[] {
    const { ese, sct } = this.#files;
    const { here } = this.#airports;
    return this.#cache.get('all', [this.#revision, here], () => layersOf(ese?.model, sct?.model, (place) => !here || distance(place, here) < NEAR_METRES));
  }

  /** The names that layers of a type have around the airport. */
  namesNear(type: string): string[] {
    return this.all.find((t) => t.type === type)?.items.flatMap((layer) => (layer.near ? layer.name : [])) ?? [];
  }

  /** Whether the sector file draws the ground of the airport. */
  get hasGround(): boolean {
    return this.all.some((t) => (t.type === 'Regions' || t.type === 'Geo') && t.items.some((layer) => layer.near));
  }

  isListed(layer: Layer): boolean {
    return this.everywhere || layer.near || this.#visible.has(layer.key);
  }

  /** What the map draws. */
  get drawing(): Drawing {
    const { ese, sct } = this.#files;
    return this.#cache.get('drawing', [this.#revision, this.#visible], () => drawingOf(ese?.model, sct?.model, this.#visible));
  }

  /** How it differs from what the screen file says. */
  get unstored(): { add: Shown[]; remove: Shown[] } {
    const { content } = this.#screens;
    if (!content?.drawsSector) return { add: [], remove: [] };
    return this.#cache.get('unstored', [content, this.#visible], () => differenceTo(content, this.#visible));
  }

  /** Runs a change of the files and forgets layers whose last object goes with it. `back` also shows what an undo brings back. */
  keepUpWith<T>(change: () => T, back: boolean): T {
    const [revision, before] = [this.#revision, this.all];
    const result = change();
    if (this.#revision === revision) return result;
    const [old, now] = [keysOf(before), keysOf(this.all)];
    const gone = old.difference(now);
    // What had another name in between was as visible as it is now.
    const wasShown = gone.size === 0 || !gone.isDisjointFrom(this.#visible);
    this.hide(gone);
    if (back && wasShown) this.show(now.difference(old));
    return result;
  }
}

const keysOf = (types: readonly LayerType[]): Set<string> => new Set(types.flatMap((t) => t.items.map((i) => i.key)));
