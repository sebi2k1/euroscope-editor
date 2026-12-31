import type { Tx } from '../../core/files/history.ts';
import type { LineId } from '../../core/files/linedoc.ts';
import { distance, middleOf, type LatLon } from '../../core/geo/coords.ts';
import { halfwayAlong } from '../../core/geo/path.ts';
import { namesOf, type OsmItem } from '../../core/osm/items.ts';
import { itemKey } from '../../core/screens/asr.ts';
import * as edit from '../../core/sector/edit.ts';
import type { Label } from '../../core/sector/ese.ts';
import type { Region } from '../../core/sector/sct.ts';
import { app } from '../app.ts';
import { osmTitle } from '../osm-kinds.ts';
import type { Selection } from '../state/selection.ts';

/** Something new in the drawn map: its lines in the file, and the layer that shows it. */
interface Drawn {
  ids: LineId[];
  layer: string;
}

type MapKind = 'region' | 'lines' | 'labels';

/** Draws in one step, selects what is new and shows it. */
function draw(label: string, kind: MapKind, put: (tx: Tx) => Drawn[]): void {
  const drawn = app.edit(label, (tx) => {
    const all = put(tx);
    app.selection = selectionOf(kind, all.flatMap((d) => d.ids));
    return all;
  });
  app.layers.show(drawn?.map((d) => d.layer) ?? []);
  // Lines have no name of their own, and several objects have no field for one.
  app.showNew(kind !== 'lines' && drawn?.length === 1);
}

function selectionOf(kind: MapKind, ids: LineId[]): Selection {
  if (kind === 'region') return { kind, id: ids[ids.length - 1], vertex: null };
  return kind === 'lines' ? { kind, ids } : { kind, from: 'ese', ids };
}

const regionKey = (name: string): string => itemKey({ type: 'Regions', name });
const textKey = ({ group, text }: Pick<Label, 'group' | 'text'>): string => itemKey({ type: 'Free Text', name: `${group}\\${text}` });

const nameFor = (what: string): string => `${app.airports.code ?? 'New'} ${what}`;

/** Lies on top of the last region of its name, or else of all regions at the airport. */
function putRegion(tx: Tx, pts: readonly LatLon[], what = 'Area'): Drawn {
  const { area } = app.drafts;
  const { here } = app.airports;
  const { doc, model } = app.files.sct!;
  const { regions } = model;
  const name = area.name.trim() || nameFor(what);
  const alike = regions.findLast((r) => r.name === name);
  const after = alike ?? regions.findLast((r) => r.pts[0] && here && distance(r.pts[0], here) < 9000) ?? regions.at(-1);
  const color = area.color || alike?.color || regions[0]?.color || '8421504';
  return { ids: [edit.addRegion(tx, doc, name, color, pts, regions, after)], layer: regionKey(name) };
}

function putLines(tx: Tx, pts: readonly LatLon[]): Drawn {
  const { line } = app.drafts;
  const { doc, model } = app.files.sct!;
  const group = line.group.trim() || nameFor('Lines');
  const after = model.segments('GEO').findLast((s) => s.group === group);
  return { ids: edit.addLines(tx, doc, group, line.color || after?.color || '', pts, after), layer: itemKey({ type: 'Geo', name: group }) };
}

function putLabel(tx: Tx, at: LatLon, text: string): Drawn {
  const { doc, model } = app.files.ese!;
  const group = app.drafts.label.group.trim() || nameFor('Labels');
  const after = model.labels.findLast((l) => l.group === group);
  return { ids: [edit.addFreetext(tx, doc, group, text, at, after)], layer: textKey({ group, text }) };
}

export const createRegion = (pts: readonly LatLon[]): void => draw('Draw region', 'region', (tx) => [putRegion(tx, pts)]);
export const createLines = (pts: readonly LatLon[]): void => draw('Draw lines', 'lines', (tx) => [putLines(tx, pts)]);

export function createLabel(at: LatLon): void {
  const { label } = app.drafts;
  draw('Add text', 'labels', (tx) => [putLabel(tx, at, label.text.trim() || 'NEW')]);
  app.drafts.label = { ...label, text: '' };
}

/** Puts objects of OpenStreetMap into the drawn map. */
export function addToMap(items: readonly OsmItem[], as: MapKind): void {
  const what = items.length === 1 ? osmTitle(items[0]) : `${items.length} objects`;
  const put = { region: putAsRegion, lines: putAsLines, labels: putAsLabel }[as];
  draw(`Add ${what} as ${as === 'labels' ? 'text' : as}`, as, (tx) => items.map((item) => put(tx, item)));
}

const putAsRegion = (tx: Tx, { pts, kind }: OsmItem): Drawn => putRegion(tx, pts, kind === 'building' ? 'Buildings' : 'Apron');
const putAsLines = (tx: Tx, { pts, closed }: OsmItem): Drawn => putLines(tx, closed ? [...pts, pts[0]] : pts);

function putAsLabel(tx: Tx, { pts, kind, closed, ref }: OsmItem): Drawn {
  const at = kind === 'stand' ? pts[pts.length - 1] : closed ? middleOf(pts) : halfwayAlong(pts);
  return putLabel(tx, at, namesOf(ref).join('/'));
}

/** What is on the map goes by names, so something with a new one has to be shown again. */
export function renameRegion(region: Region, name: string): void {
  const { doc, model } = app.files.sct!;
  const wasShown = app.layers.visible.has(regionKey(region.name));
  app.edit('Rename region', (tx) => {
    edit.renameRegion(tx, doc, region, name, model.regions);
    if (wasShown) app.layers.show([regionKey(name.trim())]);
  });
}

/** Changes texts, which show by their group and text. */
export function setLabels(label: string, labels: readonly Label[], from: 'ese' | 'sct', change: Partial<edit.LabelValues>): void {
  const { doc, model } = app.files[from]!;
  const shown = labels.filter((l) => app.layers.visible.has(textKey(l)));
  app.edit(label, (tx) => {
    for (const l of labels) edit.setLabel(tx, doc, l, change);
    app.layers.show(shown.map(({ id }) => textKey(model.label(id)!)));
  });
}

/** Draws a region after the next one that covers part of it, or before the one before. */
export function moveRegion(region: Region, later: boolean): void {
  const { doc, model } = app.files.sct!;
  const past = edit.neighbourInOrder(doc, region, later, model.regions);
  if (past) app.edit(later ? 'Draw region later' : 'Draw region earlier', (tx) => edit.moveRegion(tx, doc, region, past, model.regions));
}
