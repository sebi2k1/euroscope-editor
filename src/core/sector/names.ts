import type { Piece, Taxi } from './ese.ts';

/** What a piece is called in lists. */
export function pieceTitle(p: Piece): string {
  if (p.kind === 'exit') return `${p.runway} ${p.name}`.trim() || 'Unnamed exit';
  const name = p.name || 'Unnamed piece';
  return p.end === '' ? name : `${name} (${p.end})`;
}

/** The taxiway that a piece belongs to. Some files number the pieces of one, such as A/3. */
export const taxiwayOf = (name: string): string => name.replace(/\/.*$/, '');

/** Names of pieces to count on from. Where a stand such as G12 is reached by A/12, that number isn't one of the counted ones. */
export const countedNames = (taxis: readonly Taxi[]): string[] =>
  taxis.filter(({ name, end }) => !name.endsWith(`/${/^\p{L}*[ _-]?(\d+)\P{N}*$/u.exec(end)?.[1]}`)).map((t) => t.name);

/** After a jump this large come numbers that mean something else, such as those of stands. */
const JUMP = 10;

/**
 * A name for a new piece that continues one called `like`. Some files number the pieces of a taxiway, such as A/3, so
 * there it gets the next free number. Others give all pieces of a taxiway the same name.
 */
export function nextName(like: string, names: readonly string[]): string {
  const stem = /^(.*\/)\d+$/.exec(like)?.[1];
  if (stem === undefined) return like;
  const all = names.filter((n) => n.startsWith(stem) && /^\d+$/.test(n.slice(stem.length))).map((n) => Number(n.slice(stem.length)));
  const numbers = [...new Set(all)].sort((a, b) => a - b);
  const isNumbered = numbers.length * 2 > all.length;
  if (!isNumbered) return like;
  const last = numbers.find((n, i) => i === numbers.length - 1 || numbers[i + 1] - n > JUMP)!;
  return `${stem}${last + 1}`;
}
