import type { Limit, LimitKind } from '../../../core/traffic/stand-users.ts';

type Words = (items: readonly string[]) => string;
type Asked = Exclude<LimitKind, `NOT${string}`>;

/** What a line of a stand asks for, in few words. */
export function limitText({ kind, items }: Limit): string {
  const asked = kind.replace(/^NOT/, '') as Asked;
  const text = WORDS[asked](items);
  return asked === kind ? text : `not ${text}`;
}

const list: Words = (items) => items.join(' ');
const range: Words = ([first, last]) => (last === undefined ? `up to ${first}` : `${first}–${last}`);
const named =
  (names: Record<string, string>): Words =>
  (items) =>
    (items.join('').match(/\w/g) ?? []).map((letter) => names[letter] ?? letter).join(', ');

const WORDS: Record<Asked, Words> = {
  CALLSIGN: list,
  ATYP: list,
  ADEP: (codes) => `airports ${list(codes)}`,
  SCHENGEN: () => 'Schengen',
  'NON-SCHENGEN': () => 'non-Schengen',
  REMARKS: (texts) => `remarks ${list(texts)}`,
  USE: named({ A: 'airliners', B: 'business', C: 'cargo', H: 'helicopters', I: 'military helicopters', M: 'military', P: 'private', T: 'military transport' }),
  ENGINETYPE: named({ E: 'electric', J: 'jets', P: 'pistons', R: 'rockets', T: 'turboprops' }),
  WTC: named({ L: 'light', M: 'medium', H: 'heavy', J: 'super' }),
  CODE: (letters) => `code ${[...new Set(letters)].join('–')}`,
  WINGSPAN: (metres) => `span ${range(metres)} m`,
  LENGTH: (metres) => `length ${range(metres)} m`,
  HEIGHT: (metres) => `height ${range(metres)} m`,
  MTOW: (kilograms) => `weight ${range(kilograms)} kg`,
};
