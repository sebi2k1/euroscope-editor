import { distance, type LatLon } from '../../../core/geo/coords.ts';
import type { Plane } from '../../../core/scenario/scenario.ts';
import type { Place } from '../../../core/sector/edit.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { movePlane, turnPlane } from '../../traffic/edits.ts';
import type { Placement } from '../../traffic/placing.ts';
import { select } from '../../traffic/selection.ts';
import type { Handle } from '../pointer/handles.ts';
import { draggedTo } from '../pointer/placements.ts';
import { headingTo, isInFrame, planesIn } from '../pointer/planes.ts';
import { centreline, map, network, osm, snapAt, type Snap, type Source } from '../pointer/snap.ts';
import { placeId, type Frame, type Transient } from '../transient.ts';
import type { Drag } from './mode.ts';

export function dragMap(x: number, y: number): Drag {
  let last = { x, y };
  return {
    cursor: 'grabbing',
    move(x, y) {
      app.view.pan(x - last.x, y - last.y);
      last = { x, y };
      app.redraw();
      app.pointer.set({ at: app.view.toLatLon(x, y) });
    },
    drop() {},
  };
}

/** Moves a point of the selected object with all that meets there, or draws a new one out of a line. */
export function dragPoint(transient: Transient, handle: Handle, isAlone: boolean): Drag {
  const { index, between } = handle;
  const places = placesOf(handle, isAlone);
  const dragged = { places: new Set(places.map(placeId)), pieces: new Set(app.selected.pieces.map((p) => p.id)) };
  const sources = sourcesFor(handle);
  const piecesMoved = app.selection?.kind === 'pieces' && places.length > 1 ? `${places.length} pieces, ` : '';
  let snap: Snap | null = null;
  let to = handle.at;
  return {
    cursor: 'move',
    move(x, y, isFree) {
      snap = isFree ? null : snapAt(x, y, sources, dragged);
      to = snap?.at ?? app.view.toLatLon(x, y);
      transient.set({ snap, moved: new Map(places.map((place) => [placeId(place), to])), drawn: between ? [between[0], to, between[1]] : [] });
      app.pointer.set({ at: to, hover: `${piecesMoved}${distance(handle.at, to).toFixed(1)} m${snap?.label ? `, on ${snap.label}` : ''}` });
    },
    drop() {
      if (between) return actions.addPoint(index, to);
      actions.movePoint(places, to, snap);
      actions.markPoint(index);
    },
  };
}

/** All that meets there, or only the point of the selected piece if it is to be taken off. */
function placesOf({ at, place }: Handle, isAlone: boolean): readonly Place[] {
  if (!place) return [];
  return isAlone && app.selection?.kind === 'pieces' ? [place] : actions.placesAt(at);
}

function sourcesFor({ index, between }: Handle): readonly Source[] {
  const [piece] = app.selected.pieces;
  if (!piece) return [map, osm];
  return piece.kind === 'exit' && index === 0 && !between ? [network, centreline, osm] : [network, osm];
}

export function dragLabels(transient: Transient, x: number, y: number): Drag {
  const from = app.view.toLatLon(x, y);
  const { labels } = app.selected;
  let by: LatLon = { lat: 0, lon: 0 };
  return {
    cursor: 'move',
    move(x, y) {
      const { lat, lon } = app.view.toLatLon(x, y);
      by = { lat: lat - from.lat, lon: lon - from.lon };
      transient.set({ moved: new Map(labels.map((l) => [placeId({ line: l.id }), { lat: l.lat + by.lat, lon: l.lon + by.lon }])) });
    },
    drop: () => actions.moveLabels(by),
  };
}

/** Adds all that is in a frame to the selection. */
export function dragFrame(transient: Transient, x0: number, y0: number): Drag {
  let frame: Frame = [x0, y0, x0, y0];
  return {
    cursor: 'crosshair',
    move(x, y) {
      frame = [x0, y0, x, y];
      transient.set({ frame });
    },
    drop: () => (app.mode === 'traffic' ? selectPlanes(frame) : selectPieces(frame)),
  };
}

const selectPlanes = (frame: Frame): void => select([...new Set([...app.selected.planes, ...planesIn(frame)])]);

function selectPieces(frame: Frame): void {
  const inside = app.files.ese?.model.pieces.filter(({ pts }) => pts.length > 0 && pts.every((p) => isInFrame(frame, p))) ?? [];
  const ids = [...new Set([...app.selected.pieces, ...inside].map((p) => p.id))];
  if (ids.length > 0) app.select({ kind: 'pieces', ids, vertex: null });
}

/** Shows where an aircraft would be put. */
export function showPlane(transient: Transient, to: Placement | null, of?: Plane): void {
  transient.set({ plane: to && { of, to } });
  app.pointer.set({ at: to, hover: '' });
}

export function dragPlane(transient: Transient, plane: Plane): Drag {
  let to: Placement | null = null;
  return {
    cursor: 'move',
    move(x, y, isFree) {
      to = draggedTo(plane, x, y, isFree);
      showPlane(transient, to, plane);
    },
    drop: () => to && movePlane(plane, to),
  };
}

export function dragHeading(transient: Transient, plane: Plane): Drag {
  const { lat, lon, altitude } = plane;
  let { heading } = plane;
  return {
    cursor: 'move',
    move(x, y) {
      heading = headingTo(plane, x, y);
      showPlane(transient, { lat, lon, altitude, heading, label: '' }, plane);
    },
    drop: () => turnPlane(plane, heading),
  };
}
