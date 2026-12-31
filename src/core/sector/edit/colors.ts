import { EditError, type Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import { MAX_COLOR } from '../colors.ts';
import { replaceSpan } from '../fields.ts';

export function setDefine(tx: Tx, doc: LineDoc, id: LineId, color: number): void {
  if (!Number.isInteger(color) || color < 0 || color > MAX_COLOR) throw new EditError('This isn’t a colour.');
  const line = doc.text(id);
  const [all, before] = /^(\ufeff?\s*#define\s+\S+\s+)\d+/i.exec(line) ?? [];
  if (all === undefined) throw new EditError('This colour definition can’t be read.');
  tx.set(doc, id, replaceSpan(line, [before.length, all.length], String(color)));
}
