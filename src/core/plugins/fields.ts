import type { LatLon, Lookup } from '../geo/coords.ts';
import { parseCoord } from '../geo/notation.ts';

/** Stands for a place that can't be read. Whatever is worked out from it is unknown too. */
export const NOWHERE: LatLon = { lat: NaN, lon: NaN };

export const isKnown = ({ lat, lon }: LatLon): boolean => Number.isFinite(lat) && Number.isFinite(lon);

/** Reads the fields of a line one after the other. A number that is missing or can't be read is NaN. */
export class Fields {
  readonly #fields: readonly string[];
  readonly #lookup: Lookup;
  #next = 0;

  constructor(fields: readonly string[], lookup: Lookup) {
    this.#fields = fields;
    this.#lookup = lookup;
  }

  /** The next field with its blanks, or an empty text if there is none. */
  raw(): string {
    return this.#fields[this.#next++] ?? '';
  }

  text(): string {
    return this.raw().trim();
  }

  name(): string {
    return this.text().toUpperCase();
  }

  number(): number {
    const text = this.text();
    return text === '' ? NaN : Number(text);
  }

  /** A latitude and a longitude, or the name of a point. */
  place(): LatLon {
    const [lat, lon] = [this.#coord(0, 'lat'), this.#coord(1, 'lon')];
    if (lat === null || lon === null) return this.#named(this.text());
    this.#next += 2;
    return { lat, lon };
  }

  #named(name: string): LatLon {
    const { lat, lon } = this.#lookup(name) ?? NOWHERE;
    return { lat, lon };
  }

  #coord(ahead: number, axis: keyof LatLon): number | null {
    return parseCoord(this.#fields[this.#next + ahead]?.trim() ?? '', axis);
  }
}
