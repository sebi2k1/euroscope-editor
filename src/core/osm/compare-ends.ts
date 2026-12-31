import { nearestOnSegment, placeKey, type LatLon } from '../geo/coords.ts';
import { Lines } from '../geo/lines.ts';
import { halfwayAlong } from '../geo/path.ts';
import { inOrder } from '../lists.ts';
import { isForVehicles, type Taxi } from '../sector/ese.ts';
import { lastOf } from '../sector/network.ts';
import { together, type Comparison, type Difference } from './difference.ts';
import { namesOf, type OsmItem } from './items.ts';
import { digitsOf, splitEnd } from './names.ts';
import { distanceTo, nearestItem, SAME_PLACE, taxiableLines } from './nearness.ts';
import { BESIDE, SAME_AIRPORT } from './stand-names.ts';

/** Stands and holding points that only one of the two has, or that are elsewhere or called otherwise there. */
export function compareEnds(comparison: Comparison): Difference[] {
  const ends = comparison.net.taxis.filter((piece) => piece.end !== '' && piece.pts.length > 0 && !isForVehicles(piece));
  const found = [...compareStands(comparison, ends), ...compareHoldings(comparison, ends)];
  return ofOneNumber(found).filter(isPlausible(comparison));
}

/** Stands of one number, such as 12A and 12B, are one thing to look at. */
function ofOneNumber(found: readonly Difference[]): Difference[] {
  const keyOf = ({ kind, what, name, paths }: Difference) => {
    const number = what === 'stand' && digitsOf(name);
    return `${kind} ${what} ${number ? `${splitEnd(name)[0]} ${number}` : `${name} ${placeKey(paths[0][0])}`}`;
  };
  return together(found, keyOf, (same) => ({ name: inOrder(same.map((d) => d.name)).join(', '), metres: farthest(same) }));
}

function farthest(same: readonly Difference[]): number | undefined {
  const metres = same.flatMap((d) => d.metres ?? []);
  return metres.length === 0 ? undefined : Math.max(...metres);
}

/** Tells what is worth a look from the mistakes of OpenStreetMap, and from what a network doesn't need. */
function isPlausible({ net, at, of }: Comparison): (d: Difference) => boolean {
  const lanes = new Lines(at, of('taxiway'));
  const network = taxiableLines(net, [], at);
  const isOnTaxiway = ({ pts }: OsmItem) => lanes.has(pts[pts.length - 1], BESIDE);
  // Some are lines across the taxiway. Roads for vehicles have holding points before a runway too.
  const isByTaxiway = ({ pts }: OsmItem) => [...pts, halfwayAlong(pts)].some((p) => lanes.has(p, SAME_PLACE) || network.has(p, SAME_PLACE));
  return ({ kind, what, items }) => {
    if (kind === 'moved') return !items.every(isOnTaxiway);
    return kind !== 'missing' || what !== 'holding' || items.some(isByTaxiway);
  };
}

const ofPiece = (kind: Difference['kind'], what: Difference['what'], piece: Taxi, more: Partial<Difference> = {}): Difference => ({
  kind,
  what,
  name: piece.end,
  paths: [[lastOf(piece)]],
  items: [],
  pieces: [piece],
  ...more,
});

const missing = (what: Difference['what'], item: OsmItem): Difference => ({ kind: 'missing', what, name: item.ref, paths: [item.pts], items: [item], pieces: [] });

function compareStands({ stands: names, of }: Comparison, ends: readonly Taxi[]): Difference[] {
  const stands = of('stand');
  // Some stands have two ways in, and aircraft stop elsewhere when they come from the other side.
  const inPlace = new Set([...names.same].filter(([piece]) => names.isThere(piece)).map(([, { item }]) => item));
  const otherwise = new Set<OsmItem>();
  const found: Difference[] = [];
  for (const piece of ends.filter((end) => names.has(end))) {
    const same = names.same.get(piece);
    if (same && same.metres < SAME_AIRPORT) {
      if (!inPlace.has(same.item)) found.push(ofPiece('moved', 'stand', piece, { paths: [[lastOf(piece)], same.item.pts], items: [same.item], metres: same.metres }));
      continue;
    }
    const nearest = nearestItem(lastOf(piece), stands);
    if (nearest && nearest.metres > SAME_PLACE) found.push(ofPiece('extra', 'stand', piece));
    if (!nearest || nearest.metres > SAME_PLACE || nearest.item.ref === '') continue;
    const { item } = nearest;
    otherwise.add(item);
    // Left and right of 12 are still 12.
    const isSameNumber = namesOf(item.ref).some((name) => digitsOf(name) === digitsOf(piece.end));
    if (!isSameNumber) found.push(ofPiece('renamed', 'stand', piece, { items: [item], names: new Map([[piece, item.ref]]) }));
  }
  const unknown = stands.filter((item) => item.ref !== '' && !otherwise.has(item) && !names.knows(item));
  return [...found, ...unknown.map((item) => missing('stand', item))];
}

/** Line-up positions this close to the middle of a runway are none of OpenStreetMap's holding points, in metres. */
const LINE_UP = 30;

/** On other taxiways than those to a runway, OpenStreetMap has many more holding points than a network needs. */
const isBeforeRunway = ({ tags }: OsmItem): boolean => /^(runway|ils)/i.test(tags.get('holding_position:type') ?? '');

function compareHoldings({ stands, runways, of }: Comparison, ends: readonly Taxi[]): Difference[] {
  const holdings = of('holding');
  if (holdings.length === 0) return [];
  const isOnRunway = (p: LatLon) => runways.some(({ ends: [a, b] }) => nearestOnSegment(p, a, b).metres < LINE_UP);
  const isKnown = (piece: Taxi) => nearestItem(lastOf(piece), holdings)!.metres <= SAME_PLACE;
  const extra = ends.filter((piece) => !stands.has(piece) && !isOnRunway(lastOf(piece)) && !isKnown(piece));
  const unknown = holdings.filter(isBeforeRunway).filter((item) => ends.every((piece) => distanceTo(lastOf(piece), item) > SAME_PLACE));
  return [...extra.map((piece) => ofPiece('extra', 'holding', piece)), ...unknown.map((item) => missing('holding', item))];
}
