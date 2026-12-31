import type { Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import { isNote } from '../read.ts';
import { PLANE_LINES, type Plane, type PlaneLine } from '../scenario.ts';
import { setFields, type FieldValues } from './values.ts';

/** Every line that belongs to an aircraft, in the order of the file. Comments and empty lines don't. */
export function planeLines(doc: LineDoc, plane: Plane): LineId[] {
  const { ids } = doc.sections[0];
  const own: LineId[] = [plane.id];
  for (const id of ids.slice(doc.indexInSection(plane.id) + 1)) {
    const text = doc.text(id);
    if (isNote(text)) continue;
    if (!isLaterLine(text)) break;
    own.push(id);
  }
  return own;
}

const isLaterLine = (text: string): boolean => PLANE_LINES.some((kind) => kind !== '@' && text.startsWith(kind === '$FP' ? kind : `${kind}:`));

/** Where the long form of `$ROUTE` has the values that otherwise have lines of their own, and what EuroScope takes for those left out. */
const LONG_DEFAULTS = { first: 3, values: ['0', '12', '17'] };

/** The lines of one aircraft while it is edited. */
export class PlaneLines {
  readonly callsign: string;
  readonly #tx: Tx;
  readonly #doc: LineDoc;
  readonly #lines: Plane['lines'];

  constructor(tx: Tx, doc: LineDoc, { callsign, lines }: Pick<Plane, 'callsign' | 'lines'>) {
    this.#tx = tx;
    this.#doc = doc;
    this.callsign = callsign;
    this.#lines = { ...lines };
  }

  has(kind: PlaneLine): boolean {
    return this.#lines[kind] !== undefined;
  }

  fields(kind: PlaneLine): string[] {
    const id = this.#lines[kind];
    return id === undefined ? [] : this.#doc.text(id).split(':');
  }

  /** Changes values of a line. One that the aircraft doesn't have stays away. */
  change(kind: PlaneLine, values: FieldValues): void {
    const id = this.#lines[kind];
    if (id !== undefined) setFields(this.#tx, this.#doc, id, values);
  }

  /** Writes a whole line, or adds it below those that EuroScope writes before it. */
  write(kind: PlaneLine, text: string): void {
    const id = this.#lines[kind];
    if (id === undefined) [this.#lines[kind]] = this.#tx.insertAfter(this.#doc, this.#lastBefore(kind), [text]);
    else this.#tx.set(this.#doc, id, text);
  }

  drop(kind: PlaneLine): void {
    const id = this.#lines[kind];
    if (id !== undefined) this.#tx.remove(this.#doc, [id]);
    delete this.#lines[kind];
  }

  #lastBefore(kind: PlaneLine): LineId {
    const earlier = PLANE_LINES.slice(0, PLANE_LINES.indexOf(kind)).flatMap((k) => this.#lines[k] ?? []);
    return earlier.reduce((a, b) => (this.#doc.indexInSection(b) > this.#doc.indexInSection(a) ? b : a));
  }

  /** The long form of `$ROUTE` also holds the start, the delays and the requested altitude. */
  get hasLongRoute(): boolean {
    return this.fields('$ROUTE').length > 2;
  }

  /** Changes values of a long `$ROUTE`. Those left out before them are filled in. */
  changeLongRoute(values: FieldValues): void {
    const { length } = this.fields('$ROUTE');
    const first = Math.min(...values.map(([i]) => i));
    const missing = LONG_DEFAULTS.values.map((v, i) => [LONG_DEFAULTS.first + i, v] as const).filter(([i]) => i >= length && i < first);
    this.change('$ROUTE', [...missing, ...values]);
  }
}
