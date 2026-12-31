import { isSamePlace, type LatLon } from '../../core/geo/coords.ts';
import * as edit from '../../core/sector/edit.ts';
import type { Place } from '../../core/sector/edit.ts';
import type { Label, Piece } from '../../core/sector/ese.ts';
import { firstOf, lastOf } from '../../core/sector/network.ts';
import type { Region, Segment } from '../../core/sector/sct.ts';
import { app } from '../app.ts';
import type { Snap } from '../map/pointer/snap.ts';
import { deletePlanes } from '../traffic/edits.ts';

/** The positions in the files that move with a point of the selected object, so that what meets there stays together. */
export function placesAt(at: LatLon): Place[] {
  const { pieces, region, segments: [line] } = app.selected;
  if (pieces.length > 0) return app.files.ese!.model.pieces.flatMap((p) => p.pts).filter((p) => isSamePlace(p, at));
  if (region) return region.pts.filter((p) => isSamePlace(p, at));
  // Only the lines of one group belong together.
  const alike = line ? app.files.sct!.model.segments('GEO').filter((s) => s.group === line.group) : [];
  return alike.flatMap(edit.lineEnds).filter((end) => isSamePlace(end, at));
}

export function movePoint(places: readonly Place[], to: LatLon, snap: Snap | null): void {
  switch (app.selection?.kind) {
    case 'pieces':
      return moveInNetwork(places, to, snap);
    case 'region':
      return moveInMap('Move corner', places, to);
    case 'lines':
      return moveInMap('Move line end', places, to);
  }
}

function moveInNetwork(places: readonly Place[], to: LatLon, snap: Snap | null): void {
  const { doc, model } = app.files.ese!;
  const lines = new Set(places.map((p) => p.line));
  const own = model.pieces.filter((p) => p.pts.some((v) => lines.has(v.line)));
  const isEnd = own.some((p) => lines.has(firstOf(p).line) || lines.has(lastOf(p).line));
  app.edit(places.length > 1 ? 'Move junction' : 'Move point', (tx) => {
    edit.moveTogether(tx, doc, places, to);
    if (snap?.through && isEnd) edit.splitWhereTouched(tx, doc, model.pieces, to, new Set(own.map((p) => p.id)));
  });
}

function moveInMap(label: string, places: readonly Place[], to: LatLon): void {
  const { doc, model } = app.files.sct!;
  app.edit(label, (tx) => edit.moveTogether(tx, doc, places, to, model.lookup));
}

/** Adds a point to the selected object after the one with this number, and marks it. */
export function addPoint(after: number, at: LatLon): void {
  const { selection } = app;
  if (selection?.kind === 'pieces') {
    app.edit('Add point', (tx) => {
      edit.insertVertex(tx, app.files.ese!.doc, app.selected.pieces[0], after, at);
      app.selection = { ...selection, vertex: after + 1 };
    });
  } else if (selection?.kind === 'region') {
    app.edit('Add corner', (tx) => {
      edit.insertRegionPoint(tx, app.files.sct!.doc, app.selected.region!, after, at);
      app.selection = { ...selection, vertex: after + 1 };
    });
  } else if (selection?.kind === 'lines') {
    const { doc, model } = app.files.sct!;
    app.edit('Split line', (tx) => void edit.splitSegment(tx, doc, app.selected.segments[0], at, model.lookup));
  }
}

/** The ends of geo lines have no marks. */
export function markPoint(index: number): void {
  const { selection } = app;
  if (selection && 'vertex' in selection) app.select({ ...selection, vertex: index });
}

export function moveLabels(by: LatLon): void {
  const { selection } = app;
  if (selection?.kind !== 'labels') return;
  const { doc } = app.files[selection.from]!;
  const { labels } = app.selected;
  app.edit(labels.length > 1 ? `Move ${labels.length} texts` : 'Move text', (tx) => {
    for (const l of labels) edit.moveTogether(tx, doc, [{ line: l.id }], { lat: l.lat + by.lat, lon: l.lon + by.lon });
  });
}

/** Deletes the marked point, or else all that is selected. */
export function deleteSelection(): void {
  const { selection } = app;
  if (selection && 'vertex' in selection && selection.vertex !== null) deletePoint(selection.vertex);
  else deleteSelected();
}

function deletePoint(index: number): void {
  const { pieces, region } = app.selected;
  if (region) app.edit('Delete corner', (tx) => edit.deleteRegionPoint(tx, app.files.sct!.doc, region, index));
  else app.edit('Delete point', (tx) => edit.deleteVertex(tx, app.files.ese!.doc, pieces[0], index));
  const { selection } = app;
  // The next point takes the number of the deleted one, so none stays marked.
  if (selection && 'vertex' in selection) app.select({ ...selection, vertex: null }, false);
}

/** Deletes all that is selected, whatever point of it is marked. */
export function deleteSelected(): void {
  switch (app.selection?.kind) {
    case 'pieces':
      return deletePieces(app.selected.pieces);
    case 'region':
      return deleteRegion(app.selected.region!);
    case 'lines':
      return deleteLines(app.selected.segments);
    case 'labels':
      return deleteLabels(app.selected.labels, app.selection.from);
    case 'planes':
      return deletePlanes(app.selected.planes);
  }
}

function deletePieces(pieces: readonly Piece[]): void {
  const what = pieces.length > 1 ? `${pieces.length} pieces` : pieces[0].kind === 'exit' ? 'exit' : 'piece';
  app.edit(`Delete ${what}`, (tx) => edit.deletePieces(tx, app.files.ese!.doc, pieces));
}

function deleteRegion(region: Region): void {
  const { doc, model } = app.files.sct!;
  app.edit('Delete region', (tx) => edit.deleteRegion(tx, doc, region, model.regions));
}

function deleteLines(segments: readonly Segment[]): void {
  const { doc, model } = app.files.sct!;
  app.edit(segments.length > 1 ? `Delete ${segments.length} lines` : 'Delete line', (tx) => edit.deleteSegments(tx, doc, segments, model.segments('GEO'), model.lookup));
}

function deleteLabels(labels: readonly Label[], from: 'ese' | 'sct'): void {
  app.edit(labels.length > 1 ? `Delete ${labels.length} texts` : 'Delete text', (tx) => edit.deleteLabels(tx, app.files[from]!.doc, labels));
}
