import type { LineId } from '../../core/files/linedoc.ts';
import type { OsmItem } from '../../core/osm/items.ts';
import type { Plane } from '../../core/scenario/scenario.ts';
import type { Label, Piece } from '../../core/sector/ese.ts';
import type { Region, Runway, Segment } from '../../core/sector/sct.ts';
import type { Files } from './files.ts';
import type { OsmLayer } from './osm.ts';
import type { Scenarios } from './scenarios.ts';

/** What is selected, by its ids. An edit makes new objects of what it changes. */
export type Selection =
  | { kind: 'pieces'; ids: LineId[]; vertex: number | null }
  | { kind: 'region'; id: LineId; vertex: number | null }
  | { kind: 'lines'; ids: LineId[] }
  | { kind: 'labels'; from: 'ese' | 'sct'; ids: LineId[] }
  | { kind: 'runway'; id: LineId }
  | { kind: 'planes'; ids: LineId[] }
  | { kind: 'osm'; ids: string[] };

/** The selection with the first of these that goes with it, or without that one if it was in already. Only things of one kind go together. */
export function toggled(selection: Selection | null, found: readonly Selection[]): Selection | null {
  if (!selection || !('ids' in selection)) return found[0] ?? selection;
  const item = found.find((other) => isAlike(selection, other));
  if (!item || !('ids' in item)) return selection;
  const ids = flip<LineId | string>(selection.ids, item.ids[0]);
  if (ids.length === 0) return null;
  return { ...selection, ids, ...('vertex' in selection && { vertex: null }) } as Selection;
}

/** Texts of two files can't be changed in one go. */
const isAlike = (a: Selection, b: Selection): boolean => a.kind === b.kind && (a.kind !== 'labels' || b.kind !== 'labels' || a.from === b.from);

const flip = <T>(items: readonly T[], item: T): T[] => (items.includes(item) ? items.filter((other) => other !== item) : [...items, item]);

/** The objects that a selection means, without those that no longer exist. */
export class Selected {
  readonly #selection: () => Selection | null;
  readonly #files: Files;
  readonly #scenarios: Scenarios;
  readonly #osm: OsmLayer;

  constructor(selection: () => Selection | null, files: Files, scenarios: Scenarios, osm: OsmLayer) {
    this.#selection = selection;
    this.#files = files;
    this.#scenarios = scenarios;
    this.#osm = osm;
  }

  get pieces(): Piece[] {
    const s = this.#selection();
    return s?.kind === 'pieces' ? found(s.ids, (id) => this.#files.ese?.model.piece(id)) : [];
  }

  get region(): Region | undefined {
    const s = this.#selection();
    return s?.kind === 'region' ? this.#files.sct?.model.region(s.id) : undefined;
  }

  get segments(): Segment[] {
    const s = this.#selection();
    return s?.kind === 'lines' ? found(s.ids, (id) => this.#files.sct?.model.geoLine(id)) : [];
  }

  get labels(): Label[] {
    const s = this.#selection();
    return s?.kind === 'labels' ? found(s.ids, (id) => this.#files[s.from]?.model.label(id)) : [];
  }

  get runway(): Runway | undefined {
    const s = this.#selection();
    return s?.kind === 'runway' ? this.#files.sct?.model.runways.find((r) => r.id === s.id) : undefined;
  }

  get planes(): Plane[] {
    const s = this.#selection();
    return s?.kind === 'planes' ? found(s.ids, (id) => this.#scenarios.plane(id)) : [];
  }

  get osm(): OsmItem[] {
    const s = this.#selection();
    return s?.kind === 'osm' ? found(s.ids, (id) => this.#osm.item(id)) : [];
  }

  /** The selection without what an edit has taken away. */
  get tidied(): Selection | null {
    const s = this.#selection();
    switch (s?.kind) {
      case 'region':
        return this.region ? { ...s, vertex: vertexOf([this.region], s.vertex) } : null;
      case 'pieces':
        return this.pieces.length > 0 ? { ...s, ids: idsOf(this.pieces), vertex: vertexOf(this.pieces, s.vertex) } : null;
      case 'lines':
        return this.segments.length > 0 ? { ...s, ids: idsOf(this.segments) } : null;
      case 'labels':
        return this.labels.length > 0 ? { ...s, ids: idsOf(this.labels) } : null;
      case 'planes':
        return this.planes.length > 0 ? { ...s, ids: idsOf(this.planes) } : null;
      default:
        return s;
    }
  }
}

const found = <Id, T>(ids: readonly Id[], find: (id: Id) => T | undefined): T[] => ids.map(find).filter((item) => item !== undefined);
const idsOf = (items: readonly { id: LineId }[]): LineId[] => items.map((item) => item.id);

/** A point can only be marked in a single object. */
const vertexOf = (items: readonly { pts: readonly unknown[] }[], vertex: number | null): number | null =>
  items.length === 1 && vertex !== null && vertex < items[0].pts.length ? vertex : null;
