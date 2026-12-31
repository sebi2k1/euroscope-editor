import type { Tx } from '../files/history.ts';
import type { LineDoc, LineId } from '../files/linedoc.ts';
import { endOfSection } from '../sector/edit/sections.ts';
import { ITEM_ATTRS, itemKey, type AsrScreen, type ScreenArea } from './asr.ts';

/** Edits of screens (.asr). */

/** What a screen should show: item type and name, for example `Regions` and `EDZZ Taxiways`. */
export interface Shown {
  type: string;
  name: string;
}

/** Adds and removes items. */
export function setShown(tx: Tx, doc: LineDoc, screen: AsrScreen, add: readonly Shown[], remove: readonly Shown[]): void {
  const gone = new Set(remove.map(itemKey));
  tx.remove(doc, screen.items.filter((i) => gone.has(itemKey(i))).map((i) => i.id));
  const kept = screen.items.filter((i) => !gone.has(itemKey(i)));
  for (const [type, items] of Map.groupBy(add, (i) => i.type)) {
    const lines = items.flatMap(({ name }) => (ITEM_ATTRS[type] ?? ['']).map((attr) => `${type}:${name}:${attr}`));
    // EuroScope writes the types in alphabetical order, so a new type goes behind the last one before it.
    const last = kept.findLast((i) => i.type === type) ?? kept.findLast((i) => i.type < type);
    const above = last?.id ?? lastLineOfHead(doc);
    if (above === undefined) tx.insertAt(doc, 0, 0, lines);
    else tx.insertAfter(doc, above, lines);
  }
}

const lastLineOfHead = (doc: LineDoc): LineId | undefined => doc.order().findLast((id) => /^\ufeff?(DisplayType|SECTORFILE|SECTORTITLE)/.test(doc.text(id)));

/** Writes the visible part of the map and its rotation into the screen. */
export function setScreenView(tx: Tx, doc: LineDoc, screen: AsrScreen, area: ScreenArea, rotation: number): void {
  const corners = [area.lat1, area.lon1, area.lat2, area.lon2].map((v) => v.toFixed(6));
  setLine(tx, doc, screen.lines.area, `WINDOWAREA:${corners.join(':')}`);
  if (Math.abs(rotation - screen.rotation) < 0.000005) return;
  const written = screen.lines.rotation === null ? '' : doc.text(screen.lines.rotation);
  const decimals = /\.(\d+)\s*$/.exec(written)?.[1].length ?? 5;
  setLine(tx, doc, screen.lines.rotation, `DisplayRotation:${rotation.toFixed(decimals)}`);
}

function setLine(tx: Tx, doc: LineDoc, id: LineId | null, text: string): void {
  if (id === null) tx.insertAt(doc, 0, endOfSection(doc, 0), [text]);
  else tx.set(doc, id, text);
}
