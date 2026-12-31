import type { LatLon } from '../../../core/geo/coords.ts';
import type { OsmItem } from '../../../core/osm/items.ts';
import type { Plane } from '../../../core/scenario/scenario.ts';
import type { Label, Piece } from '../../../core/sector/ese.ts';
import type { Region, Runway, Segment } from '../../../core/sector/sct.ts';
import { app } from '../../app.ts';
import type { Selection } from '../../state/selection.ts';
import { isOnLabel } from '../labels.ts';
import { shapeOf } from '../shapes.ts';
import { worldY } from '../view.ts';
import { planesAt } from './planes.ts';
import { awayFrom, isInside, nearestStretch, spotAt, type Spot } from './spot.ts';

/** Something on the map under the pointer. */
export type Hit =
  /** `after` is the number of the point before the place that was hit. */
  | { kind: 'piece'; piece: Piece; after: number; at: LatLon }
  | { kind: 'label'; label: Label }
  | { kind: 'line'; segment: Segment }
  | { kind: 'region'; region: Region }
  | { kind: 'runway'; runway: Runway }
  | { kind: 'plane'; plane: Plane }
  | { kind: 'osm'; item: OsmItem };

const REACH_PX = 7;

/** Everything under the pointer, best match first. */
export function hitsAt(x: number, y: number): Hit[] {
  // With a scenario, the ground is only there to look at.
  if (app.scenarios.current) return planesAt(x, y).map((plane) => ({ kind: 'plane', plane }));
  const spot = spotAt(x, y, REACH_PX);
  // What is edited comes first, and areas last because everything lies in one.
  return [piecesAt, labelsAt, linesAt, runwaysAt, osmLinesAt, regionsAt, osmAreasAt].flatMap((find) => find(spot));
}

function piecesAt(spot: Spot): Hit[] {
  if (!app.layers.network) return [];
  const pieces = app.files.ese?.model.pieces.filter((p) => p.pts.length > 1) ?? [];
  return nearestOf(pieces, (piece) => nearestStretch(shapeOf(piece), spot)).map(({ item, index }) => ({ kind: 'piece', piece: item, after: index, at: spot.at }));
}

const labelsAt = ({ x, y }: Spot): Hit[] => app.layers.drawing.labels.filter((l) => isOnLabel(l, x, y, 2.5)).map((label) => ({ kind: 'label', label }));

/** The geo lines on the map. */
export const shownLines = (): readonly Segment[] => app.layers.drawing.segments.find((s) => s.section === 'GEO')?.list ?? [];

function linesAt(spot: Spot): Hit[] {
  const isBeside = ({ a, b }: Segment) => Math.max(a.lon, b.lon) >= spot.box.x0 && Math.min(a.lon, b.lon) <= spot.box.x1;
  return nearestOf(shownLines().filter(isBeside), ({ a, b }) => inReach(spot, a, b)).map(({ item }) => ({ kind: 'line', segment: item }));
}

const runwaysAt = (spot: Spot): Hit[] => app.layers.drawing.runways.filter(({ ends }) => inReach(spot, ...ends)).map((runway) => ({ kind: 'runway', runway }));

function inReach(spot: Spot, a: LatLon, b: LatLon): { away: number } | undefined {
  const away = awayFrom(spot, a.lon, worldY(a.lat), b.lon, worldY(b.lat));
  return away <= spot.reach ? { away } : undefined;
}

/** Those that `find` finds near, the nearest first. */
function nearestOf<T, Near extends { away: number }>(items: readonly T[], find: (item: T) => Near | undefined): (Near & { item: T })[] {
  const found = items.flatMap((item) => {
    const near = find(item);
    return near ? [{ ...near, item }] : [];
  });
  return found.sort((a, b) => a.away - b.away);
}

/** Where several meet, the smaller ones are harder to click and come first. */
function osmLinesAt(spot: Spot): Hit[] {
  const size = ({ kind }: OsmItem) => (kind === 'holding' ? 0 : kind === 'stand' ? 1 : 2);
  const found = nearestOf(app.osm.shown.filter((i) => !i.closed), (item) => nearestStretch(shapeOf(item), spot));
  return found.sort((a, b) => size(a.item) - size(b.item)).map(({ item }) => ({ kind: 'osm', item }));
}

/** The one drawn last is on top. */
const regionsAt = (spot: Spot): Hit[] => app.layers.drawing.regions.filter((r) => isInside(shapeOf(r), spot)).reverse().map((region) => ({ kind: 'region', region }));

/** What lies in something else is on top. */
function osmAreasAt(spot: Spot): Hit[] {
  const width = (item: OsmItem) => shapeOf(item).box.x1 - shapeOf(item).box.x0;
  const found = app.osm.shown.filter((i) => i.closed && isInside(shapeOf(i), spot));
  return found.sort((a, b) => width(a) - width(b)).map((item) => ({ kind: 'osm', item }));
}

/** What a click there selects. */
export function selectionOf(hit: Hit): Selection {
  switch (hit.kind) {
    case 'piece':
      return { kind: 'pieces', ids: [hit.piece.id], vertex: null };
    case 'label':
      return { kind: 'labels', from: app.files.sourceOf(hit.label), ids: [hit.label.id] };
    case 'line':
      return { kind: 'lines', ids: [hit.segment.id] };
    case 'region':
      return { kind: 'region', id: hit.region.id, vertex: null };
    case 'runway':
      return { kind: 'runway', id: hit.runway.id };
    case 'plane':
      return { kind: 'planes', ids: [hit.plane.id] };
    case 'osm':
      return { kind: 'osm', ids: [hit.item.id] };
  }
}

export const isSameHit = (a: Hit | null, b: Hit | null): boolean => a === b || (a !== null && b !== null && JSON.stringify(selectionOf(a)) === JSON.stringify(selectionOf(b)));
