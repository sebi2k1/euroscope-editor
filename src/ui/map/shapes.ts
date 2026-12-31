import { isOnEarth, type LatLon } from '../../core/geo/coords.ts';
import type { Segment } from '../../core/sector/sct.ts';
import { emptyBox, grow, worldY, type Box } from './view.ts';

/** World coordinates of a shape, kept as long as the shape itself. A changed line makes a new shape. */
export interface Shape {
  xs: Float64Array;
  ys: Float64Array;
  box: Box;
}

const shapes = new WeakMap<object, Shape>();

export function shapeOf(item: { pts: readonly LatLon[] }): Shape {
  let s = shapes.get(item);
  if (!s) {
    // Sector files use positions off the globe for "nothing here".
    const pts = item.pts.filter((p) => isOnEarth(p));
    const box = emptyBox();
    const xs = Float64Array.from(pts, (p) => p.lon);
    const ys = Float64Array.from(pts, (p) => worldY(p.lat));
    for (let i = 0; i < xs.length; i++) grow(box, xs[i], ys[i]);
    shapes.set(item, (s = { xs, ys, box }));
  }
  return s;
}

/** Lines of one colour, four numbers each. */
export interface Batch {
  color: string;
  coords: Float64Array;
}

const batches = new WeakMap<readonly Segment[], Batch[]>();

export function batchesOf(segments: readonly Segment[]): Batch[] {
  let found = batches.get(segments);
  if (!found) {
    found = [...Map.groupBy(segments, (s) => s.color)].map(([color, list]) => {
      const coords = new Float64Array(list.length * 4);
      list.forEach((s, i) => coords.set([s.a.lon, worldY(s.a.lat), s.b.lon, worldY(s.b.lat)], i * 4));
      return { color, coords };
    });
    batches.set(segments, found);
  }
  return found;
}
