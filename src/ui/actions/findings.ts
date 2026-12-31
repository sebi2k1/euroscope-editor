import type { LineId } from '../../core/files/linedoc.ts';
import { RULES, type Finding } from '../../core/findings.ts';
import type { LatLon } from '../../core/geo/coords.ts';
import { planeLines } from '../../core/scenario/edit.ts';
import { app } from '../app.ts';
import type { OpenFile } from '../state/files.ts';
import type { Selection } from '../state/selection.ts';
import { useScenario } from './scenarios.ts';
import { showPlane } from './traffic.ts';
import { bringIntoView, zoomTo } from './view.ts';

/** Selects pieces and brings them into view if they aren't. */
export function showPieces(ids: LineId[], vertex: number | null = null): void {
  app.tool = 'select';
  app.select({ kind: 'pieces', ids, vertex }, false);
  bringIntoView(app.selected.pieces.flatMap((p) => p.pts));
}

export function showFinding(f: Finding): void {
  const plane = f.plane === undefined ? undefined : app.scenarios.plane(f.plane);
  if (plane) {
    showPlane(plane);
    return app.setPanel('checks');
  }
  app.selection = selectionFor(f) ?? app.selection;
  if (f.at) return zoomTo([f.at]);
  const file = app.files.all.find((o) => o.doc === f.doc);
  if (file && f.piece === undefined) showLine(file, f.line);
  else app.changed();
}

function selectionFor({ piece, doc, line }: Finding): Selection | undefined {
  const { ese, sct } = app.files;
  if (piece !== undefined && ese?.model.piece(piece)) return { kind: 'pieces', ids: [piece], vertex: null };
  if (doc === sct?.doc && sct.model.region(line)) return { kind: 'region', id: line, vertex: null };
  return undefined;
}

/** Shows the place a line of a file is about. */
export function showLine(file: OpenFile, line: LineId): void {
  const isShown = file.kind === 'scenario' ? showLineOfScenario(file, line) : showLineOfGround(file, line);
  if (!isShown) app.say(`Line ${file.doc.lineNumber(line)} of ${file.name} has no place on the map.`);
}

function showLineOfScenario(file: OpenFile, line: LineId): boolean {
  if (app.scenarios.current !== file) useScenario(file);
  const plane = app.scenarios.traffic!.planes.find((p) => planeLines(file.doc, p).includes(line));
  if (plane) showPlane(plane);
  return plane !== undefined;
}

function showLineOfGround(file: OpenFile, line: LineId): boolean {
  if (app.scenarios.current) useScenario(null);
  const piece = file.kind === 'ese' && app.files.ese!.model.pieces.find((p) => p.id === line || p.pts.some((v) => v.line === line));
  if (piece) {
    showPieces([piece.id]);
    return true;
  }
  const found = file.kind === 'ese' ? inEse(line) : file.kind === 'sct' ? inSct(line) : undefined;
  if (!found) return false;
  app.select(found.selection, false);
  zoomTo(found.pts);
  return true;
}

interface OnMap {
  selection: Selection;
  pts: readonly LatLon[];
}

function inEse(line: LineId): OnMap | undefined {
  const label = app.files.ese!.model.label(line);
  return label && { selection: { kind: 'labels', from: 'ese', ids: [line] }, pts: [label] };
}

function inSct(line: LineId): OnMap | undefined {
  const { model } = app.files.sct!;
  const region = model.regions.find((r) => r.id === line || r.nameLine === line || r.pts.some((v) => v.line === line));
  if (region) return { selection: { kind: 'region', id: region.id, vertex: null }, pts: region.pts };
  const segment = model.geoLine(line);
  if (segment) return { selection: { kind: 'lines', ids: [line] }, pts: [segment.a, segment.b] };
  const label = model.label(line);
  return label && { selection: { kind: 'labels', from: 'sct', ids: [line] }, pts: [label] };
}

/** More than any airport has. It keeps a fix that brings its own finding back from running for good. */
const MOST_FIXES = 2000;

/** All fixable findings of one kind in one step. Each fix changes the network, so they are looked up anew. */
export function fixAll(rule: Finding['rule']): void {
  let count = 0;
  app.edit(`Fix all: ${RULES[rule].title.toLowerCase()}`, (tx) => {
    const skipped = new Set<LineId>();
    for (let n = 0; n < MOST_FIXES; n++) {
      const next = app.checks.findings.find((f) => f.rule === rule && f.fix && !skipped.has(f.line));
      if (!next) break;
      const before = tx.steps.length;
      next.fix!.run(tx);
      if (tx.steps.length === before) skipped.add(next.line);
      else count++;
    }
  });
  if (count > 0) app.say(`${count} fixed. One undo takes them all back.`);
}
