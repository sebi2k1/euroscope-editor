import { EditError, type Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import { areaAround, isOverlapping } from '../../geo/area.ts';
import type { LatLon } from '../../geo/coords.ts';
import { replaceSpan, spanOf, splitComment, type Span } from '../fields.ts';
import type { Region } from '../sct.ts';
import { positionsIn } from '../spans.ts';
import { pointLine, positionText, setPosition } from './positions.ts';
import { appendTo } from './sections.ts';
import { colorValue, filledText } from './values.ts';

/** Edits of regions. `all` are the regions of the file: one without a name line of its own has the name of the one before it. */

export function insertRegionPoint(tx: Tx, doc: LineDoc, region: Region, after: number, at: LatLon): LineId {
  const like = region.pts.find((p) => p.line !== region.id)?.line ?? region.id;
  return tx.insertAfter(doc, region.pts[after].line, [pointLine(doc, like, at)])[0];
}

export function deleteRegionPoint(tx: Tx, doc: LineDoc, region: Region, index: number): void {
  if (region.pts.length <= 3) throw new EditError('A region needs at least three points. Delete the whole region instead.');
  const holdsColor = region.pts[index].line === region.id;
  // The line with the colour takes over the next point, whose line goes instead.
  if (holdsColor) setPosition(tx, doc, region.id, 0, region.pts[index + 1]);
  tx.remove(doc, [region.pts[holdsColor ? index + 1 : index].line]);
}

/** The words before the first point: the colour, which the older way to write it has the name in front of. */
function headWords(doc: LineDoc, region: Region): { name?: Span; color?: Span } {
  const { data } = splitComment(doc.text(region.id));
  const words = [...(positionsIn(data, 1)?.prefix ?? data).matchAll(/\S+/g)].map(spanOf);
  return words.length > 1 ? { name: words[0], color: words[1] } : { color: words[0] };
}

export function setRegionColor(tx: Tx, doc: LineDoc, region: Region, color: string): void {
  const span = headWords(doc, region).color;
  if (!span) throw new EditError('This region has no colour to change.');
  tx.set(doc, region.id, replaceSpan(doc.text(region.id), span, colorValue(color)));
}

const nameLineOf = (name: string): string => `REGIONNAME ${name}`;

/** Adds a name line above the first line of a region. */
const nameAbove = (tx: Tx, doc: LineDoc, region: Region, name: string): LineId =>
  tx.insertAt(doc, doc.sectionOf(region.id), doc.indexInSection(region.id), [nameLineOf(name)])[0];

/** The region after this one in the same section, if it has its name from there. */
function heirOf(doc: LineDoc, region: Region, all: readonly Region[]): Region | undefined {
  const next = all[all.indexOf(region) + 1];
  const isHeir = next && next.nameLine === null && doc.sectionOf(next.id) === doc.sectionOf(region.id) && !headWords(doc, next).name;
  return isHeir ? next : undefined;
}

export function renameRegion(tx: Tx, doc: LineDoc, region: Region, value: string, all: readonly Region[]): void {
  const name = filledText(value, 'A region name');
  if (name === region.name) return;
  const heir = heirOf(doc, region, all);
  if (heir) nameAbove(tx, doc, heir, region.name);
  const span = headWords(doc, region).name;
  if (span && /\s/.test(name)) throw new EditError('This file writes the name in front of the colour, so it can’t contain spaces.');
  if (span) tx.set(doc, region.id, replaceSpan(doc.text(region.id), span, name));
  else if (region.nameLine === null) nameAbove(tx, doc, region, name);
  else tx.set(doc, region.nameLine, renamed(doc.text(region.nameLine), name));
}

function renamed(line: string, name: string): string {
  const [, before, , after] = /^(\s*REGIONNAME\s+)(.*?)(\s*(?:;.*)?)$/i.exec(line) ?? [];
  return before === undefined ? nameLineOf(name) : before + name + after;
}

/** Its own name line if it has one, its colour line and its points. */
export function regionLines(doc: LineDoc, region: Region): LineId[] {
  const { ids } = doc.sections[doc.sectionOf(region.id)];
  const last = region.pts.at(-1)?.line ?? region.id;
  return ids.slice(doc.indexInSection(region.nameLine ?? region.id), doc.indexInSection(last) + 1);
}

export function deleteRegion(tx: Tx, doc: LineDoc, region: Region, all: readonly Region[]): void {
  const lines = regionLines(doc, region);
  const heir = heirOf(doc, region, all);
  if (heir && headWords(doc, region).name) nameAbove(tx, doc, heir, heir.name);
  tx.remove(doc, heir ? lines.filter((id) => id !== region.nameLine) : lines);
}

/** The next region in the order of drawing that covers part of this one, or the one before. Moving past it is the smallest step one can see. */
export function neighbourInOrder(doc: LineDoc, region: Region, later: boolean, all: readonly Region[]): Region | undefined {
  const at = all.indexOf(region);
  const area = areaAround(region.pts);
  const isNeighbour = (other: Region) => doc.sectionOf(other.id) === doc.sectionOf(region.id) && isOverlapping(areaAround(other.pts), area);
  return later ? all.slice(at + 1).find(isNeighbour) : all.slice(0, at).findLast(isNeighbour);
}

/** Moves a region behind or in front of another one of the same section by moving its lines. */
export function moveRegion(tx: Tx, doc: LineDoc, region: Region, past: Region, all: readonly Region[]): void {
  const section = doc.sectionOf(region.id);
  if (section !== doc.sectionOf(past.id)) throw new EditError('These regions are in different [REGIONS] sections, so their order can’t be changed here.');
  const heirs = [heirOf(doc, region, all), heirOf(doc, past, all)];
  for (const heir of heirs) if (heir && heir !== region && heir !== past) withOwnName(tx, doc, heir);
  const lines = regionLines(doc, withOwnName(tx, doc, region));
  const others = regionLines(doc, withOwnName(tx, doc, past));
  const isForward = doc.indexInSection(lines[0]) < doc.indexInSection(others[0]);
  const { ids } = doc.sections[section];
  tx.move(doc, lines, isForward ? others[others.length - 1] : ids[doc.indexInSection(others[0]) - 1]);
}

/** Without one, it would change its name when it moves. */
function withOwnName(tx: Tx, doc: LineDoc, region: Region): Region {
  if (region.nameLine !== null || headWords(doc, region).name) return region;
  return { ...region, nameLine: nameAbove(tx, doc, region, region.name) };
}

/** Adds a region behind `after`, or at the end. */
export function addRegion(tx: Tx, doc: LineDoc, name: string, color: string, pts: readonly LatLon[], all: readonly Region[], after?: Region): LineId {
  if (pts.length < 3) throw new EditError('A region needs at least three points.');
  const head = nameLineOf(filledText(name, 'A region name'));
  const linesOf = ([first, ...others]: string[]) => [head, `${colorValue(color)} ${first.trimStart()}`, ...others];
  if (!after) return appendTo(tx, doc, 'REGIONS', (shift) => linesOf(pts.map((p) => positionText(p, shift))))[1];
  const lines = linesOf(pts.map((p) => pointLine(doc, after.pts[1]?.line ?? after.id, p)));
  const heir = heirOf(doc, after, all);
  if (heir) nameAbove(tx, doc, heir, heir.name);
  return tx.insertAfter(doc, regionLines(doc, after).at(-1)!, lines)[1];
}
