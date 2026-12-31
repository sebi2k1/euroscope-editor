import { middleOf, type LatLon } from '../../../core/geo/coords.ts';
import { lineEnds, type Place } from '../../../core/sector/edit.ts';
import { app } from '../../app.ts';

/** A point of the selected object that can be dragged. */
export interface Handle {
  /** The number of the point, or of the one before it. */
  index: number;
  at: LatLon;
  /** Where the file has it. */
  place?: Place;
  /** Its neighbours, if it is no point yet and dragging it adds one there. */
  between?: readonly [LatLon, LatLon];
}

const REACH_PX = 11;
/** Points that are closer together have no handle between them. */
const LEAST_PX = 36;

/** The handles of the selected object. Several objects at once have none. */
export function handles(): Handle[] {
  const { pieces, region, segments } = app.selected;
  if (pieces.length === 1) return handlesOf(pieces[0].pts);
  if (region) return handlesOf(region.pts, true);
  if (segments.length === 1) return handlesOf(lineEnds(segments[0]));
  return [];
}

const handlesOf = (pts: readonly (LatLon & Place)[], isClosed = false): Handle[] => [...pts.map((at, index) => ({ index, at, place: at })), ...middlesOf(pts, isClosed)];

function middlesOf(pts: readonly LatLon[], isClosed: boolean): Handle[] {
  const stretches = (isClosed ? [...pts, pts[0]] : pts).slice(1).map((next, index) => [pts[index], next] as const);
  return stretches.flatMap((between, index) => (pixelsBetween(...between) < LEAST_PX ? [] : [{ index, at: middleOf(between), between }]));
}

function pixelsBetween(a: LatLon, b: LatLon): number {
  const [[ax, ay], [bx, by]] = [app.view.toScreen(a), app.view.toScreen(b)];
  return Math.hypot(ax - bx, ay - by);
}

/** The handle under the pointer. A real point wins over one between two at the same distance. */
export function handleAt(x: number, y: number): Handle | undefined {
  const away = (handle: Handle) => {
    const [hx, hy] = app.view.toScreen(handle.at);
    return Math.hypot(hx - x, hy - y) + (handle.between ? 2 : 0);
  };
  return handles().filter((h) => away(h) < REACH_PX).sort((a, b) => away(a) - away(b))[0];
}
