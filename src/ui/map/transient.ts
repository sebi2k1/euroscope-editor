import type { LatLon } from '../../core/geo/coords.ts';
import type { Plane } from '../../core/scenario/scenario.ts';
import type { Place } from '../../core/sector/edit.ts';
import type { Placement } from '../traffic/placing.ts';
import type { Hit } from './pointer/hits.ts';
import type { Snap } from './pointer/snap.ts';

/** Two opposite corners on the screen. */
export type Frame = readonly [x0: number, y0: number, x1: number, y1: number];

interface Content {
  hover: Hit | null;
  /** New places of points that are being dragged, by `placeId`. */
  moved: ReadonlyMap<string, LatLon>;
  /** What the pointer has found to join. */
  snap: Snap | null;
  /** The points that are drawn so far, and the place that the next one would get. */
  drawn: readonly LatLon[];
  cursor: LatLon | null;
  /** Selects what is in it. */
  frame: Frame | null;
  /** Where an aircraft goes that is being dragged, or a new one if there is no `of`. */
  plane: { of?: Plane; to: Placement } | null;
}

const NOTHING: Readonly<Content> = { hover: null, moved: new Map(), snap: null, drawn: [], cursor: null, frame: null, plane: null };

/** Names a position in a file. */
export const placeId = ({ line, pair = 0 }: Place): string => `${line}/${pair}`;

/** What the pointer does on the map right now. Only the map cares about it, and draws it anew after each change. */
export class Transient {
  #now = NOTHING;
  readonly #changed: () => void;

  constructor(changed: () => void) {
    this.#changed = changed;
  }

  get now(): Readonly<Content> {
    return this.#now;
  }

  set(change: Partial<Content>): void {
    this.#now = { ...this.#now, ...change };
    this.#changed();
  }

  clear(): void {
    this.set(NOTHING);
  }
}

export type Now = Transient['now'];

/** Where a point of a file is, also while it is dragged. */
export const placeNow = ({ moved }: Now, point: LatLon & Place): LatLon => moved.get(placeId(point)) ?? point;
