import { isSamePlace, type LatLon } from '../../../core/geo/coords.ts';
import * as actions from '../../actions.ts';
import { app, type Tool } from '../../app.ts';
import { centreline, map, network, osm, snapAt, type Snap, type Source } from '../pointer/snap.ts';
import type { Transient } from '../transient.ts';
import type { Click, Mode } from './mode.ts';

export type SketchTool = Extract<Tool, 'taxi' | 'exit' | 'area' | 'line' | 'measure'>;

interface Sketch {
  /** What its points join, and what the first one does if that is something else. */
  joins: readonly Source[];
  begins?: readonly Source[];
  isArea?: boolean;
  /** Complete as soon as it reaches the network again. */
  endsAtNetwork?: boolean;
  /** Without it, the points are only there to look at. */
  create?: (pts: readonly LatLon[], snaps: readonly (Snap | null)[]) => void;
}

const SKETCHES: Record<SketchTool, Sketch> = {
  taxi: { joins: [network, osm], endsAtNetwork: true, create: actions.createTaxi },
  exit: { joins: [network, osm], begins: [network, centreline, osm], endsAtNetwork: true, create: actions.createExit },
  area: { joins: [map, osm], isArea: true, create: actions.createRegion },
  line: { joins: [map, osm], create: actions.createLines },
  measure: { joins: [network, map, osm] },
};

interface Corner {
  at: LatLon;
  snap: Snap | null;
}

/** Draws something new point by point, or measures along the points. */
export class Sketching implements Mode {
  readonly cursor = 'crosshair';
  readonly #sketch: Sketch;
  readonly #transient: Transient;
  #corners: readonly Corner[] = [];

  constructor(tool: SketchTool, transient: Transient) {
    this.#sketch = SKETCHES[tool];
    this.#transient = transient;
  }

  hover(x: number, y: number, isFree: boolean): void {
    const { at, snap } = this.#cornerAt(x, y, isFree);
    this.#transient.set({ snap, cursor: at });
    app.pointer.set({ at, hover: '' });
  }

  click({ x, y, isFree }: Click): void {
    const corner = this.#cornerAt(x, y, isFree);
    const [first] = this.#corners;
    const last = this.#corners.at(-1);
    // The second click of a double click lands on the point that is already there.
    if (last && isSamePlace(last.at, corner.at)) return;
    if (this.#sketch.isArea && this.#corners.length > 2 && isSamePlace(first.at, corner.at)) return this.finish();
    this.#set([...this.#corners, corner]);
    if (this.#sketch.endsAtNetwork && last && corner.snap?.piece) this.finish();
  }

  doubleClick(): void {
    this.finish();
  }

  finish(): void {
    const corners = this.#corners;
    const { create, isArea } = this.#sketch;
    if (corners.length === 0) return;
    if (create && corners.length < (isArea ? 3 : 2)) return app.say(isArea ? 'A region needs three corners.' : 'Click at least two points.', 'error');
    this.#set([]);
    create?.(corners.map((c) => c.at), corners.map((c) => c.snap));
  }

  takeBack(): boolean {
    if (this.#corners.length === 0) return false;
    this.#set(this.#corners.slice(0, -1));
    return true;
  }

  giveUp(): boolean {
    if (this.#corners.length === 0) return false;
    this.#set([]);
    return true;
  }

  #cornerAt(x: number, y: number, isFree: boolean): Corner {
    const { joins, begins = joins } = this.#sketch;
    const snap = isFree ? null : snapAt(x, y, this.#corners.length === 0 ? begins : joins);
    return { at: snap?.at ?? app.view.toLatLon(x, y), snap };
  }

  #set(corners: readonly Corner[]): void {
    this.#corners = corners;
    this.#transient.set({ drawn: corners.map((c) => c.at) });
    app.pointer.set({ drawing: corners.length });
  }
}
