import { nearestOnSegment } from '../../../core/geo/coords.ts';
import { chainOf } from '../../../core/sector/chain.ts';
import type { Piece } from '../../../core/sector/ese.ts';
import type { Segment } from '../../../core/sector/sct.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { toggled, type Selection } from '../../state/selection.ts';
import { isOnLabel } from '../labels.ts';
import { describe } from '../pointer/describe.ts';
import { handleAt } from '../pointer/handles.ts';
import { hitsAt, isSameHit, selectionOf } from '../pointer/hits.ts';
import { isEditable, isOnTurningDot, planesAt } from '../pointer/planes.ts';
import type { Transient } from '../transient.ts';
import { dragFrame, dragHeading, dragLabels, dragPlane, dragPoint } from './drags.ts';
import type { Click, Drag, Mode } from './mode.ts';

/** Clicks this close together, in pixels and milliseconds, belong together. */
const SAME_PLACE_PX = 4;
const DOUBLE_CLICK_MS = 400;

/** Selects what is clicked, and moves what is selected. */
export class Selecting implements Mode {
  readonly #transient: Transient;
  #isOverHandle = false;
  #last: { x: number; y: number; time: number; count: number } | null = null;
  /** What was selected before the last click went on to what lies underneath. */
  #left: Selection | null = null;

  constructor(transient: Transient) {
    this.#transient = transient;
  }

  get cursor(): string {
    if (this.#isOverHandle) return 'move';
    return this.#transient.now.hover ? 'pointer' : 'default';
  }

  hover(x: number, y: number): void {
    this.#isOverHandle = app.mode === 'traffic' ? grabAircraft(this.#transient, x, y) !== undefined : handleAt(x, y) !== undefined;
    const hover = this.#isOverHandle ? null : (hitsAt(x, y)[0] ?? null);
    if (!isSameHit(this.#transient.now.hover, hover)) this.#transient.set({ hover });
    app.pointer.set({ at: app.view.toLatLon(x, y), hover: hover ? describe(hover) : '' });
  }

  grab(x: number, y: number, isMore: boolean, isAlone: boolean): Drag | undefined {
    if (app.mode === 'traffic') return grabAircraft(this.#transient, x, y) ?? (isMore ? dragFrame(this.#transient, x, y) : undefined);
    const handle = handleAt(x, y);
    if (handle) return dragPoint(this.#transient, handle, isAlone);
    if (isMore) return dragFrame(this.#transient, x, y);
    return app.selected.labels.some((l) => isOnLabel(l, x, y, 4)) ? dragLabels(this.#transient, x, y) : undefined;
  }

  click(click: Click): void {
    const { x, y, time, isMore } = click;
    const before = this.#last && !isMore && Math.hypot(this.#last.x - x, this.#last.y - y) < SAME_PLACE_PX ? this.#last : null;
    // The second half of a double click has its own meaning.
    if (before && time - before.time < DOUBLE_CLICK_MS) return;
    // After Escape it begins with the topmost again.
    const count = before && app.selection ? before.count + 1 : 0;
    this.#last = { x, y, time, count };
    this.#left = null;
    if (isMore) return toggleAt(x, y);
    if (clickHandle(x, y)) return;
    if (count > 0) this.#left = app.selection;
    selectAt(x, y, count);
  }

  /** Selects a whole chain of lines, or adds a point to a piece. */
  doubleClick(x: number, y: number): void {
    if (this.#left) app.select(this.#left);
    const { segments, pieces } = app.selected;
    if (segments.length === 1) selectChain(segments[0]);
    else if (pieces.length === 1) addPoint(pieces[0], x, y);
  }
}

function grabAircraft(transient: Transient, x: number, y: number): Drag | undefined {
  const [plane, another] = app.selected.planes;
  if (!plane || another) return undefined;
  if (isOnTurningDot(x, y)) return dragHeading(transient, plane);
  return isEditable() && planesAt(x, y).includes(plane) ? dragPlane(transient, plane) : undefined;
}

function toggleAt(x: number, y: number): void {
  const next = toggled(app.selection, hitsAt(x, y).map(selectionOf));
  // One that has nothing to go with stays, because it can be many clicks of work.
  if (next !== app.selection) app.select(next);
}

function clickHandle(x: number, y: number): boolean {
  const handle = handleAt(x, y);
  if (handle?.between) actions.addPoint(handle.index, handle.at);
  else if (handle) actions.markPoint(handle.index);
  return handle !== undefined;
}

/** Clicking again on the same spot goes to what lies underneath. */
function selectAt(x: number, y: number, count: number): void {
  const hits = hitsAt(x, y);
  app.select(hits.length > 0 ? selectionOf(hits[count % hits.length]) : null);
}

function selectChain(segment: Segment): void {
  const chain = chainOf(segment, app.files.sct!.model.segments('GEO'));
  app.select({ kind: 'lines', ids: chain.map((s) => s.id) });
}

function addPoint({ id, pts }: Piece, x: number, y: number): void {
  const hit = hitsAt(x, y).find((h) => h.kind === 'piece' && h.piece.id === id);
  const handle = handleAt(x, y);
  // There is no use in a second point at the same place.
  if (hit?.kind !== 'piece' || (handle && !handle.between)) return;
  actions.addPoint(hit.after, nearestOnSegment(hit.at, pts[hit.after], pts[hit.after + 1]).at);
}
