import { namesOf } from './items.ts';

/** Names of taxiways and stands, as sector files and OpenStreetMap write them. */

export const plain = (name: string): string => name.toUpperCase().replace(/[^\p{L}\p{N}.]/gu, '');

/** Whether two names are the same taxiway: L1 and "L1 west", but not L1 and L12. */
export function isSameTaxiway(name: string, ref: string): boolean {
  const wordsOf = (text: string) => text.toUpperCase().split(/[^\p{L}\p{N}.]+/u);
  return plain(name) === plain(ref) || wordsOf(name).some((word) => word !== '' && wordsOf(ref).includes(word));
}

/** Without leading zeros: 5 and 05 are one stand. */
export const bare = (ref: string): string => plain(ref).replace(/(^|\D)0+(?=\d)/g, '$1');

export const digitsOf = (ref: string): string => bare(ref).replace(/\D/g, '');

/** The letters that a name begins with. */
export const lettersOf = (name: string): string => /^\p{L}*/u.exec(name)![0];

/** Splits an end point name into what is in front, such as G or STAND, and the rest. */
export function splitEnd(end: string): [prefix: string, rest: string] {
  const [prefix] = /^\p{L}+(?:[ _-]|(?=\d))/u.exec(end) ?? [''];
  return [prefix, end.slice(prefix.length)];
}

/** What an end point has in front of the name that OpenStreetMap has for the stand: the G of G12, and of G05 where that is 5. */
export function prefixOf(end: string, ref: string): string | undefined {
  const names = namesOf(ref).map(bare);
  const start = [...end.matchAll(/[\p{L}\p{N}]/gu)].find(({ index }) => names.includes(bare(end.slice(index))));
  return start && end.slice(0, start.index);
}

/** Whether an end point is the stand of this name. `prefixes` are known to be in front of the names. */
export function isStand(end: string, ref: string, prefixes: Iterable<string>): boolean {
  const withoutPrefix = [...prefixes].filter((prefix) => end.startsWith(prefix)).map((prefix) => end.slice(prefix.length));
  const own = [end, splitEnd(end)[1], ...withoutPrefix].map(bare);
  return namesOf(ref).some((name) => bare(name) !== '' && own.includes(bare(name)));
}
