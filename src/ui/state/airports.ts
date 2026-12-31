import { distance, type LatLon } from '../../core/geo/coords.ts';
import { byName } from '../../core/lists.ts';
import { airportsOf, type Airport } from '../../core/sector/airports.ts';
import { Cache, revisionOf } from './cache.ts';
import type { Files } from './files.ts';

/** München FIR comes first. */
const FIRST = ['EDDM', 'EDDP', 'EDDN'];

/** The airports in the open files, and the one that is on the map. */
export class Airports {
  code: string | null = null;
  readonly #files: Files;
  readonly #cache = new Cache();

  constructor(files: Files) {
    this.#files = files;
  }

  get all(): Airport[] {
    const { ese, sct } = this.#files;
    return this.#cache.get('all', [revisionOf(ese, 'GROUND'), revisionOf(sct, 'AIRPORT', 'RUNWAY')], () =>
      airportsOf(ese?.model.pieces ?? [], sct?.model.points('AIRPORT') ?? [], sct?.model.runways ?? []),
    );
  }

  get here(): Airport | undefined {
    return this.find(this.code);
  }

  find(code: string | null | undefined): Airport | undefined {
    return this.all.find((a) => a.code === code);
  }

  nearest(place: LatLon, metres: number): Airport | undefined {
    const near = this.all.filter((a) => distance(a, place) < metres);
    return near.sort((a, b) => distance(a, place) - distance(b, place))[0];
  }

  /** The one to begin with: from the München FIR, or else the one with the largest ground network. */
  get likeliest(): Airport | undefined {
    const first = FIRST.map((code) => this.find(code)).find((a) => a !== undefined);
    return first ?? this.all.toSorted((a, b) => b.pieces.length - a.pieces.length)[0];
  }

  /** For the picker. */
  get groups(): { title: string; airports: Airport[] }[] {
    const sorted = this.all.toSorted((a, b) => byName(a.code, b.code));
    const first = FIRST.flatMap((code) => sorted.filter((a) => a.code === code));
    const rest = sorted.filter((a) => !FIRST.includes(a.code));
    return [
      { title: 'München FIR', airports: first },
      { title: 'With a ground network', airports: rest.filter((a) => a.pieces.length > 0) },
      { title: 'Without a ground network', airports: rest.filter((a) => a.pieces.length === 0) },
    ].filter((g) => g.airports.length > 0);
  }
}
