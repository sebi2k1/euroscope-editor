import { nextName, taxiwayOf } from '../../sector/names.ts';
import { namesOf } from '../items.ts';
import { lettersOf, prefixOf, splitEnd } from '../names.ts';

/** New names in the way of those that a network has already. */

/** Of several names, the first. */
export const firstName = (ref: string): string => namesOf(ref)[0] ?? '';

/** A name for one more piece of a taxiway: L1/4 where the pieces are numbered, else L1. */
export function newName(taxiway: string, names: readonly string[]): string {
  const own = names.find((name) => taxiwayOf(name) === taxiway);
  if (own !== undefined) return nextName(own, names);
  const areMostNumbered = names.filter((name) => /\/\d+$/.test(name)).length * 2 > names.length;
  return areMostNumbered ? `${taxiway}/1` : taxiway;
}

/** The end point name of a stand. EuroScope takes one that doesn't begin with a letter for the usage flag. */
export const endName = (prefix: string, ref: string): string => (lettersOf(prefix + ref) === '' ? `G${prefix}${ref}` : prefix + ref);

/** The number of a stand as its end point name has it. */
export const standNumber = (end: string, ref = ''): string => end.slice((prefixOf(end, ref) ?? splitEnd(end)[0]).length);

export interface Numbered {
  front: string;
  number: string;
  rest: string;
}

/** Where the stand is in the name of its piece: the 12 of L/12, or of L/12.2 for a second one. */
export function withNumber(name: string, end: string, stand: string): Numbered | undefined {
  const rest = /\.\d+$/.exec(name)?.[0] ?? '';
  const front = name.slice(0, name.length - rest.length);
  // As much of the end point as there is, but not less than its number.
  let from = Math.max(end.length - stand.length, splitEnd(end)[0].length);
  if (from === end.length || !front.endsWith(end.slice(from))) return undefined;
  while (from > 0 && front.endsWith(end.slice(from - 1))) from--;
  const number = end.slice(from);
  return { front: front.slice(0, front.length - number.length), number, rest };
}

/** Where the piece to G12 has the number 12 in its name, the one to G13 has 13. */
export function numberLike(end: string, number: string, other: string): string {
  const prefix = end.slice(0, end.length - number.length);
  return other.startsWith(prefix) ? other.slice(prefix.length) : other;
}

/** An end point name with a star in place of its taxiway: HOLD_* for HOLD_L, because the first L belongs to another word. */
export function patternOf(end: string, taxiway: string): string | undefined {
  if (taxiway === '' || end.includes('*')) return undefined;
  const at = taxiwayIn(end, taxiway);
  return at < 0 ? undefined : `${end.slice(0, at)}*${end.slice(at + taxiway.length)}`;
}

function taxiwayIn(end: string, taxiway: string): number {
  const escaped = taxiway.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
  const word = new RegExp(String.raw`(?<![\p{L}\p{N}])${escaped}(?![\p{L}\p{N}])`, 'u').exec(end);
  if (word) return word.index;
  // Without anything in between, it comes last, or first if it ends in a digit: L1CAT2.
  if (end.endsWith(taxiway)) return end.length - taxiway.length;
  const isFirst = /\d$/.test(taxiway) && end.startsWith(taxiway) && !/^\d/.test(end.slice(taxiway.length));
  return isFirst ? 0 : -1;
}
