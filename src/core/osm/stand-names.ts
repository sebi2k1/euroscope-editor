import { distance, placeKey, type LatLon } from '../geo/coords.ts';
import { addTo } from '../lists.ts';
import type { Taxi } from '../sector/ese.ts';
import { firstOf, lastOf, type Network } from '../sector/network.ts';
import { namesOf, type OsmItem } from './items.ts';
import { digitsOf, isStand, lettersOf, prefixOf, splitEnd } from './names.ts';
import { distanceTo, nearestItem, SAME_PLACE, type Nearest } from './nearness.ts';

/** How far a stand may be beside the line that leads to it, in metres. */
export const BESIDE = 10;
/** Stands of one number that are further apart have nothing to do with each other. */
export const SAME_AIRPORT = 1000;

/** How the network writes the name of a stand that OpenStreetMap has at the same place. */
interface Spelling {
  at: LatLon;
  /** What it has in front of the name. */
  prefix: string;
  name: string;
}

/** Tells the stands of a network from its holding points, by what those have in front that OpenStreetMap knows too. */
export class StandNames {
  /** The nearest object of the same name for each end point that has one. */
  readonly same = new Map<Taxi, Nearest>();
  readonly #ends: Taxi[];
  readonly #endsByNumber: Map<string, Taxi[]>;
  readonly #holdings: readonly OsmItem[];
  readonly #prefixes = new Set<string>();
  readonly #spellings: Spelling[];
  readonly #net: Network;
  /** Where aircraft leave a runway. */
  readonly #exits: Set<string>;

  constructor(net: Network, items: readonly OsmItem[]) {
    this.#net = net;
    this.#exits = new Set(net.exits.filter((exit) => exit.pts.length > 0).flatMap((exit) => [placeKey(firstOf(exit)), placeKey(lastOf(exit))]));
    this.#holdings = items.filter((item) => item.kind === 'holding');
    this.#ends = net.taxis.filter((piece) => piece.end !== '' && piece.pts.length > 0);
    this.#endsByNumber = Map.groupBy(this.#ends, (piece) => digitsOf(piece.end));
    this.#match(items.filter((item) => item.kind === 'stand'));
    this.#spellings = this.#spellingsOf();
  }

  /** Whether a piece leads to a stand. */
  has(piece: Taxi): boolean {
    if (piece.end === '' || piece.pts.length === 0) return false;
    const [prefix, rest] = splitEnd(piece.end);
    if (this.isThere(piece) || (this.#prefixes.has(prefix) && /^\d/.test(rest))) return true;
    // The way on leads past a holding point. Behind most stands there is nothing.
    const at = lastOf(piece);
    return !this.#goesOn(placeKey(at)) && !this.#holdings.some((holding) => distanceTo(at, holding) < SAME_PLACE);
  }

  /** Whether OpenStreetMap has a stand of the same name at the end of a piece. */
  isThere(piece: Taxi): boolean {
    return (this.same.get(piece)?.metres ?? Infinity) <= BESIDE;
  }

  /** Whether the network has this stand, though it may be elsewhere. */
  knows(stand: OsmItem): boolean {
    const isIt = (piece: Taxi) => this.has(piece) && isStand(piece.end, stand.ref, this.#prefixes) && distanceTo(lastOf(piece), stand) < SAME_AIRPORT;
    return namesOf(stand.ref).some((name) => this.#endsByNumber.get(digitsOf(name))?.some(isIt));
  }

  /** What a stand of this name gets in front here, going by the nearest one that both have. */
  prefixNear(ref: string, at: LatLon): string | undefined {
    const near = this.#spellings.toSorted((a, b) => distance(a.at, at) - distance(b.at, at));
    // One with the same letters knows best. Where 12 is G12, G8 can be the whole name, unless G9 is GG9.
    const alike = near.find((other) => lettersOf(other.name) === lettersOf(ref));
    if (alike) return alike.prefix;
    const [nearest] = near;
    return nearest && ref.startsWith(nearest.prefix) ? '' : nearest?.prefix;
  }

  /** A name with its number as the network writes it: 07 where there is a 05, and 7 where there is a 5. */
  written(ref: string): string {
    const small = this.#spellings.flatMap(({ name }) => /\d+/.exec(name) ?? []).find((digits) => Number(digits) < 10);
    return small === undefined ? ref : ref.replace(/\d+/, (digits) => digits.replace(/^0+(?=\d)/, '').padStart(small.length, '0'));
  }

  #match(stands: readonly OsmItem[]): void {
    const byNumber = new Map<string, OsmItem[]>();
    for (const stand of stands) for (const number of new Set(namesOf(stand.ref).map(digitsOf))) addTo(byNumber, number, stand);
    this.#matchOnce(byNumber, Infinity);
    // That GP6 is stand P6 can only be known once G5 was found at stand 5.
    this.#matchOnce(byNumber, BESIDE);
    // Where stands have a G, L3 isn't stand 3.
    for (const piece of this.same.keys()) if (!this.isThere(piece) && !this.#isPrefix(splitEnd(piece.end)[0])) this.same.delete(piece);
  }

  #matchOnce(byNumber: ReadonlyMap<string, OsmItem[]>, within: number): void {
    for (const piece of this.#ends) {
      if (this.isThere(piece)) continue;
      const alike = byNumber.get(digitsOf(piece.end))?.filter((stand) => isStand(piece.end, stand.ref, this.#prefixes)) ?? [];
      const nearest = nearestItem(lastOf(piece), alike);
      if (nearest && nearest.metres <= within) this.same.set(piece, nearest);
    }
    for (const piece of this.same.keys()) if (this.isThere(piece)) this.#prefixes.add(splitEnd(piece.end)[0]);
    this.#prefixes.delete('');
  }

  #spellingsOf(): Spelling[] {
    return [...this.same].flatMap(([piece, { item }]) => {
      const prefix = this.isThere(piece) ? prefixOf(piece.end, item.ref) : undefined;
      return prefix === undefined ? [] : [{ at: lastOf(piece), prefix, name: piece.end.slice(prefix.length) }];
    });
  }

  #isPrefix(prefix: string): boolean {
    return prefix === '' || this.#prefixes.size === 0 || this.#prefixes.has(prefix);
  }

  #goesOn(place: string): boolean {
    return this.#exits.has(place) || (this.#net.junctions.get(place)?.ends.length ?? 0) > 1;
  }
}
