import type { LineDoc } from '../files/linedoc.ts';
import type { Finding } from '../findings.ts';
import { itemKey, type AsrScreen } from './asr.ts';
import type { LayerType } from './layers.ts';

/** What a screen shows although none of the open files has it. */
export function checkScreen(name: string, doc: LineDoc, screen: AsrScreen, layers: readonly LayerType[]): Finding[] {
  const known = new Set(layers.flatMap((l) => l.items.map((i) => i.key)));
  const unknown = screen.items.filter((i) => !known.has(itemKey(i)));
  return unknown.map((i) => ({ rule: 'screen', text: `${name}, line ${doc.lineNumber(i.id)}: ${i.type} “${i.name}”`, doc, line: i.id }));
}
