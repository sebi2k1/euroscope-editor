import { isIn } from '../../core/geo/area.ts';
import { byId } from '../../core/lists.ts';
import { compareWithOsm } from '../../core/osm/compare.ts';
import type { Difference } from '../../core/osm/difference.ts';
import type { OsmItem, OsmKind } from '../../core/osm/items.ts';
import { mergeOsm, type OsmData } from '../../core/osm/merge.ts';
import type { OsmFileData } from '../../core/osm/objects.ts';
import { areaOf } from '../../core/osm/request.ts';
import type { Airport } from '../../core/sector/airports.ts';
import type { Airports } from './airports.ts';
import { Cache } from './cache.ts';

/** A file from OpenStreetMap. It is only looked at, so there is nothing to save. */
export interface OsmFile extends OsmFileData {
  path: string;
  name: string;
  time: string;
}

/** The layer from OpenStreetMap, to compare the others with. */
export class OsmLayer {
  on = false;
  files: readonly OsmFile[] = [];
  /** The airports whose data is on its way, and those where it didn't come. */
  readonly asked = new Map<string, 'waiting' | 'failed'>();
  #hidden: ReadonlySet<OsmKind> = new Set();
  readonly #airports: Airports;
  readonly #cache = new Cache();

  constructor(airports: Airports) {
    this.#airports = airports;
  }

  /** Downloads often have the same name. Only one that has the same objects takes the place of the one before. */
  add(file: OsmFile): void {
    const ids = new Set(file.items.map((i) => i.id));
    this.files = [...this.files.filter((old) => old.path !== file.path || !old.items.some((i) => ids.has(i.id))), file];
  }

  /** What it has at the airport. */
  get data(): OsmData {
    const { here } = this.#airports;
    return this.#cache.get('data', [this.files, here], () => {
      const area = here && areaOf(here);
      const near = area ? this.files.map((f) => ({ ...f, items: f.items.filter((i) => i.pts.some((p) => isIn(area, p))) })) : [];
      return mergeOsm(near.filter((f) => f.items.length > 0));
    });
  }

  item(id: string): OsmItem | undefined {
    return byId(this.data.items).get(id);
  }

  isShown(kind: OsmKind): boolean {
    return !this.#hidden.has(kind);
  }

  show(kind: OsmKind, on: boolean): void {
    this.#hidden = on ? this.#hidden.difference(new Set([kind])) : this.#hidden.union(new Set([kind]));
  }

  /** What of it is on the map. */
  get shown(): readonly OsmItem[] {
    const { items } = this.data;
    return this.#cache.get('shown', [items, this.on, this.#hidden], () => (this.on ? items.filter((i) => this.isShown(i.kind)) : []));
  }

  /** What it and the ground network have differently. */
  get differences(): Difference[] {
    const { here } = this.#airports;
    const { items } = this.data;
    return this.#cache.get('differences', [items, here], () => (here ? compareWithOsm(here.network, here.runways, items, here) : []));
  }
}

/** How many objects of these files are at an airport. */
export function countAt(files: readonly OsmFile[], airport: Airport | undefined): number {
  const area = airport && areaOf(airport);
  return area ? files.flatMap((f) => f.items).filter((i) => isIn(area, i.pts[0])).length : 0;
}
