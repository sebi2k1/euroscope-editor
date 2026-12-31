import type { LineDoc } from '../files/linedoc.ts';

/**
 * The colours of a symbology settings file, by item, for example `geo:line`. EuroScope takes the colour of
 * everything from there that has none of its own in the sector file.
 */
export function parseSymbology(doc: LineDoc): Map<string, number> {
  const colors = new Map<string, number>();
  for (const id of doc.order()) {
    const m = /^([^:]+):([^:]+):(\d+):/.exec(doc.text(id));
    if (m) colors.set(`${m[1]}:${m[2]}`.toLowerCase(), Number(m[3]));
  }
  return colors;
}
