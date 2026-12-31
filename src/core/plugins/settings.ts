import type { LineDoc } from '../files/linedoc.ts';

const COLOR = /^Color_(\w+)\s*=\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i;
/** What comes after such a line only counts for one callsign. */
const CALLSIGN = /^[[{]/;

/** The colours in `TopSkySettings.txt`, as `red,green,blue`. TopSky's maps use them without defining them. */
export function parsePluginColors(doc: LineDoc): Map<string, string> {
  const colors = new Map<string, string>();
  for (const id of doc.order()) {
    const line = doc.text(id).trim();
    if (CALLSIGN.test(line)) break;
    const [, name, ...rgb] = COLOR.exec(line) ?? [];
    if (name) colors.set(name.toUpperCase(), rgb.join(','));
  }
  return colors;
}
