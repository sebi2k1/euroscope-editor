import type { LineId } from '../../../core/files/linedoc.ts';
import { distance, nearestOnSegment, type LatLon } from '../../../core/geo/coords.ts';
import type { Place } from '../../../core/sector/edit.ts';
import type { Piece, Taxi } from '../../../core/sector/ese.ts';
import { app } from '../../app.ts';
import { shapeOf } from '../shapes.ts';
import { placeId } from '../transient.ts';
import { shownLines } from './hits.ts';
import { isNear, spotAt, type Spot } from './spot.ts';

/** What a point joins that is drawn or dragged. */
export interface Snap {
  at: LatLon;
  label: string;
  /** The piece of the network that it belongs to. */
  piece?: Piece;
  /** Set when it lies between the ends of a piece, so that this one has to be split. */
  through?: Taxi;
}

/** What doesn't count, because it is being dragged itself. */
export interface Dragged {
  places: ReadonlySet<string>;
  pieces: ReadonlySet<LineId>;
}

/** Finds something of one kind to join near the pointer. */
export type Source = (spot: Spot, dragged: Dragged) => Snap | null;

const REACH_PX = 10;
const NOTHING: Dragged = { places: new Set(), pieces: new Set() };

/** What the first of the sources finds that finds anything. */
export function snapAt(x: number, y: number, sources: readonly Source[], dragged = NOTHING): Snap | null {
  const spot = spotAt(x, y, REACH_PX);
  for (const find of sources) {
    const snap = find(spot, dragged);
    if (snap) return snap;
  }
  return null;
}

interface Found {
  metres: number;
  snap: Snap;
}

function nearest(found: readonly Found[], { metres }: Spot): Snap | null {
  return found.filter((f) => f.metres < metres).sort((a, b) => a.metres - b.metres)[0]?.snap ?? null;
}

const pointNear = ({ at }: Spot, { lat, lon }: LatLon, more: Omit<Snap, 'at'>): Found => ({ metres: distance(at, { lat, lon }), snap: { at: { lat, lon }, ...more } });

function lineNear(spot: Spot, a: LatLon, b: LatLon, more: Omit<Snap, 'at'>): Found {
  const { at, metres } = nearestOnSegment(spot.at, a, b);
  return { metres, snap: { at, ...more } };
}

/** The ground network: ends of pieces rather than their other points, and these rather than the lines between them. */
export const network: Source = (spot, dragged) => {
  const pieces = app.files.ese?.model.pieces.filter((p) => isNear(shapeOf(p), spot)) ?? [];
  const isStill = (place: Place) => !dragged.places.has(placeId(place));
  const points = pieces.flatMap((piece) =>
    piece.pts.filter(isStill).map((p) => {
      const isEnd = p === piece.pts[0] || p === piece.pts.at(-1);
      const found = pointNear(spot, p, { label: piece.name, piece, through: !isEnd && piece.kind === 'taxi' ? piece : undefined });
      return isEnd ? { ...found, metres: found.metres * 0.7 } : found;
    }),
  );
  const taxis = pieces.filter((p) => p.kind === 'taxi').filter((p) => !dragged.pieces.has(p.id));
  const lines = () =>
    taxis.flatMap((piece) =>
      piece.pts.slice(1).flatMap((b, i) => (isStill(piece.pts[i]) && isStill(b) ? [lineNear(spot, piece.pts[i], b, { label: piece.name, piece, through: piece })] : [])),
    );
  return nearest(points, spot) ?? nearest(lines(), spot);
};

/** The centrelines of the runways, where exits begin. */
export const centreline: Source = (spot) =>
  nearest((app.airports.here?.runways ?? []).map(({ ends: [a, b] }) => lineNear(spot, a, b, { label: `Runway ${a.name}/${b.name}` })), spot);

/** What is visible of the drawn map: corners of regions, ends of lines and of runways. */
export const map: Source = (spot, dragged) => {
  const { regions, runways } = app.layers.drawing;
  const isStill = (place: Place) => !dragged.places.has(placeId(place));
  const isBeside = ({ lon }: LatLon) => Math.abs(lon - spot.at.lon) < spot.reach;
  const corners = regions.filter((r) => isNear(shapeOf(r), spot)).flatMap((r) => r.pts.filter((p) => isBeside(p) && isStill(p)).map((p) => pointNear(spot, p, { label: r.name })));
  const lineEnds = shownLines().flatMap(({ id, a, b, group }) => [
    ...(isBeside(a) && isStill({ line: id, pair: 0 }) ? [pointNear(spot, a, { label: group })] : []),
    ...(isBeside(b) && isStill({ line: id, pair: 1 }) ? [pointNear(spot, b, { label: group })] : []),
  ]);
  const thresholds = runways.flatMap((r) => r.ends).map((end) => pointNear(spot, end, { label: `Runway ${end.name}` }));
  return nearest([...corners, ...lineEnds, ...thresholds], spot);
};

/** OpenStreetMap: points before the lines between them. */
export const osm: Source = (spot) => {
  const items = app.osm.shown.filter((i) => isNear(shapeOf(i), spot)).map(({ ref, closed, pts }) => ({ more: { label: `OSM ${ref}`.trim() }, pts: closed ? [...pts, pts[0]] : pts }));
  const points = items.flatMap(({ more, pts }) => pts.map((p) => pointNear(spot, p, more)));
  const lines = () => items.flatMap(({ more, pts }) => pts.slice(1).map((b, i) => lineNear(spot, pts[i], b, more)));
  return nearest(points, spot) ?? nearest(lines(), spot);
};
