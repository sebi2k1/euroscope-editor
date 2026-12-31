import { EditError, type Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import type { LatLon } from '../../geo/coords.ts';
import { DEFAULT_GROUP, type Label } from '../ese.ts';
import { colonFields, replaceSpan, setColonField } from '../fields.ts';
import { shiftAt, type Shift } from '../offset.ts';
import { labelSpans } from '../spans.ts';
import { positionText } from './positions.ts';
import { appendTo } from './sections.ts';
import { colorValue, filledText, plainText } from './values.ts';

/** Edits of free texts in the .ese and of labels in the .sct. */

export interface LabelValues {
  text: string;
  /** Only for free texts. */
  group: string;
  /** Only for labels of the .sct. */
  color: string;
}

export function setLabel(tx: Tx, doc: LineDoc, label: Label, change: Partial<LabelValues>): void {
  const isFreetext = doc.sections[doc.sectionOf(label.id)].name === 'FREETEXT';
  const line = doc.text(label.id);
  tx.set(doc, label.id, isFreetext ? changedFreetext(line, label, change) : changedLabel(line, change));
}

const groupValue = (value: string): string => plainText(value, 'A group name') || DEFAULT_GROUP;

function changedFreetext(line: string, label: Label, change: Partial<LabelValues>): string {
  const text = change.text === undefined ? undefined : filledText(change.text, 'A free text');
  const group = change.group === undefined ? undefined : groupValue(change.group);
  const hasGroup = colonFields(line).length > 3;
  if (group === undefined) return text === undefined ? line : setColonField(line, hasGroup ? 3 : 2, text);
  return setColonField(setColonField(line, 2, group), 3, text ?? label.text);
}

function changedLabel(line: string, { text, color }: Partial<LabelValues>): string {
  if (text !== undefined && (text.trim() === '' || /["\r\n]/.test(text))) throw new EditError('A label can’t be empty or contain a quotation mark.');
  const colored = color === undefined ? line : withColor(line, colorValue(color));
  return text === undefined ? colored : colored.replace(/"[^"]*"/, () => `"${text}"`);
}

function withColor(line: string, color: string): string {
  const spans = labelSpans(line);
  if (!spans) return line;
  const end = spans.positions[0].lon[1];
  return spans.color ? replaceSpan(line, spans.color, color) : replaceSpan(line, [end, end], ` ${color}`);
}

/** Adds a free text to the .ese, after another one or at the end. */
export function addFreetext(tx: Tx, doc: LineDoc, group: string, text: string, at: LatLon, after?: Label): LineId {
  const values = [groupValue(group), filledText(text, 'A free text')];
  const linesWith = (shift: Shift) => [[positionText(at, shift, ':'), ...values].join(':')];
  return (after ? tx.insertAfter(doc, after.id, linesWith(shiftAt(doc, after.id))) : appendTo(tx, doc, 'FREETEXT', linesWith))[0];
}

export function deleteLabels(tx: Tx, doc: LineDoc, labels: readonly Label[]): void {
  tx.remove(doc, labels.map((l) => l.id));
}
