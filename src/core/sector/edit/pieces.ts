import { EditError, type Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import type { LatLon } from '../../geo/coords.ts';
import type { Exit, Piece, Taxi } from '../ese.ts';
import { colonFields, setColonField } from '../fields.ts';
import { addBlock } from './blocks.ts';
import { filledText, plainText, speedValue } from './values.ts';

/** Adds taxiway pieces and runway exits, and edits what their first line says. */

export interface TaxiValues {
  name: string;
  speed: string;
  flag: number | null;
  end: string;
}

export interface ExitValues {
  runway: string;
  name: string;
  side: string;
  speed: string;
}

/** Only checks what is given, so that an odd value elsewhere in the line is no obstacle. */
function checkedTaxi({ name, speed, flag, end }: Partial<TaxiValues>): Partial<TaxiValues> {
  if (flag != null && (!Number.isInteger(flag) || flag < 0)) throw new EditError('The usage flag is a whole number.');
  return {
    ...(name !== undefined && { name: filledText(name, 'A taxiway name') }),
    ...(speed !== undefined && { speed: speedValue(speed) }),
    ...(flag !== undefined && { flag }),
    ...(end !== undefined && { end: endName(end) }),
  };
}

function endName(value: string): string {
  const name = plainText(value, 'An end point name');
  if (/^\P{L}/u.test(name)) throw new EditError('An end point name starts with a letter, or EuroScope reads it as the usage flag.');
  return name;
}

function checkedExit({ runway, name, side, speed }: Partial<ExitValues>): Partial<ExitValues> {
  if (side !== undefined && !/^(LEFT|RIGHT)$/i.test(side)) throw new EditError('An exit leaves to the LEFT or to the RIGHT.');
  return {
    ...(runway !== undefined && { runway: filledText(runway, 'A runway') }),
    ...(name !== undefined && { name: filledText(name, 'An exit name') }),
    ...(side !== undefined && { side }),
    ...(speed !== undefined && { speed: speedValue(speed) }),
  };
}

export function setTaxi(tx: Tx, doc: LineDoc, piece: Taxi, change: Partial<TaxiValues>): void {
  const values = checkedTaxi(change);
  let line = doc.text(piece.id);
  if (values.name !== undefined) line = setColonField(line, 1, values.name);
  if (values.speed !== undefined) line = setColonField(line, 2, values.speed);
  if (values.flag !== undefined || values.end !== undefined) line = withUsage(line, values.flag === undefined ? piece.flag : values.flag, values.end ?? piece.end);
  tx.set(doc, piece.id, line);
}

/** Sets the usage flag and the end point name, both of which can be left out. */
function withUsage(line: string, flag: number | null, end: string): string {
  // An existing line may spell out an empty usage flag. Keep that form.
  const hasEmptyFlag = colonFields(line)[3] === '';
  if (flag === null && !(hasEmptyFlag && end !== '')) return setColonField(setColonField(line, 4, null), 3, end || null);
  return setColonField(setColonField(line, 3, String(flag ?? '')), 4, end || null);
}

export function setExit(tx: Tx, doc: LineDoc, exit: Exit, change: Partial<ExitValues>): void {
  const { runway, name, side, speed } = checkedExit(change);
  const line = [runway, name, side, speed].reduce<string>((text, value, i) => (value === undefined ? text : setColonField(text, i + 1, value)), doc.text(exit.id));
  tx.set(doc, exit.id, line);
}

export function addTaxi(tx: Tx, doc: LineDoc, values: TaxiValues, pts: readonly LatLon[], after?: Piece): LineId {
  if (pts.length < 2) throw new EditError('A piece needs at least two points.');
  const { name, speed, flag, end } = checkedTaxi(values);
  const header = withUsage(`TAXI:${name}:${speed}`, flag ?? null, end ?? '');
  return addBlock(tx, doc, header, pts, after);
}

export function addExit(tx: Tx, doc: LineDoc, values: ExitValues, pts: readonly LatLon[], after?: Piece): LineId {
  if (pts.length < 2) throw new EditError('An exit needs at least two points.');
  const { runway, name, side, speed } = checkedExit(values);
  return addBlock(tx, doc, ['EXIT', runway, name, side, speed].join(':'), pts, after);
}
