import type { Tx } from '../../files/history.ts';
import type { LineDoc } from '../../files/linedoc.ts';
import { setTaxi, type TaxiValues } from '../../sector/edit.ts';
import type { Taxi } from '../../sector/ese.ts';
import { countedNames } from '../../sector/names.ts';
import { lastOf, type Network } from '../../sector/network.ts';
import type { Difference } from '../difference.ts';
import { namesOf, type OsmItem } from '../items.ts';
import { lettersOf, splitEnd } from '../names.ts';
import { StandNames } from '../stand-names.ts';
import { endName, firstName, newName, numberLike, withNumber } from './names.ts';

/** Gives pieces the names that OpenStreetMap has for them. */
export function rename(tx: Tx, doc: LineDoc, net: Network, items: readonly OsmItem[], { what, names = new Map() }: Difference): void {
  const valuesFor = what === 'taxiway' ? taxiwayNames(net) : standNames(net, items);
  for (const [piece, ref] of names) setTaxi(tx, doc, piece, valuesFor(piece, ref));
}

type NewValues = (piece: Taxi, ref: string) => Partial<TaxiValues>;

function taxiwayNames(net: Network): NewValues {
  const all = countedNames(net.taxis);
  return (_, ref) => {
    const name = newName(firstName(ref), all);
    all.push(name);
    return { name };
  };
}

function standNames(net: Network, items: readonly OsmItem[]): NewValues {
  const stands = new StandNames(net, items);
  const ends = new Set(net.taxis.map((piece) => piece.end));
  const given = new Map<string, string>();
  // G12 becomes GB3 where all stands have a G. Elsewhere, A12 becomes B3 or A13.
  const prefixFor = (piece: Taxi, name: string): string | undefined => {
    const near = stands.prefixNear(name, lastOf(piece));
    return near !== undefined && piece.end.startsWith(near) ? near : undefined;
  };
  const endFor = (piece: Taxi, name: string): string => {
    const usualPrefix = lettersOf(name) === '' ? splitEnd(piece.end)[0] : '';
    return endName(prefixFor(piece, name) || usualPrefix, stands.written(name));
  };
  return (piece, ref) => {
    const wanted = namesOf(ref).map((name) => endFor(piece, name));
    // Two end points at one stand with two names get one each. Two ways to one end point stay together.
    const key = `${piece.end} ${ref}`;
    const end = given.get(key) ?? wanted.find((free) => !ends.has(free)) ?? wanted[0];
    given.set(key, end);
    ends.add(end);
    const numbered = withNumber(piece.name, piece.end, piece.end.slice(prefixFor(piece, firstName(ref))?.length));
    return numbered ? { end, name: numbered.front + numberLike(piece.end, numbered.number, end) + numbered.rest } : { end };
  };
}
