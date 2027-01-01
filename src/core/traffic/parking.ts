import { distance, placeKey, type LatLon } from '../geo/coords.ts';
import { nearestOnLine, pathLength, placeOnLine, type OnLine } from '../geo/path.ts';
import { median } from '../lists.ts';
import { standAt, type Stand } from '../plugins/stands.ts';
import type { Taxi } from '../sector/ese.ts';
import { firstOf, lastOf, type Junction, type Network } from '../sector/network.ts';
import { findRoute } from '../sector/route.ts';

/** How aircraft stand on the lines of the ground network. */

/** An aircraft on the lead-in line of a stand, or at another named end. */
export interface Parked {
  piece: Taxi;
  /** Metres left to the end that has the name. */
  gap: number;
  /** The direction of the line. */
  heading: number;
}

/** Aircraft further than this from the end of a line aren't at that end. */
const MOST_GAP = 60;
/** And they stand on the line, give or take this much. */
const MOST_BESIDE = 5;

export function parkedAt(p: LatLon, taxis: readonly Taxi[]): Parked | undefined {
  const isNear = (piece: Taxi) => piece.end !== '' && piece.pts.length > 1 && distance(p, lastOf(piece)) <= MOST_GAP;
  const found = taxis.filter(isNear).flatMap((piece) => parkedOn(piece, p) ?? []);
  return found.sort((a, b) => a.gap - b.gap)[0];
}

function parkedOn(piece: Taxi, p: LatLon): Parked | undefined {
  const spot = nearestOnLine(p, piece.pts);
  if (!spot || spot.away > MOST_BESIDE) return undefined;
  const gap = pathLength(piece.pts) - spot.from;
  return gap <= MOST_GAP ? { piece, gap, heading: spot.heading } : undefined;
}

/** The place `gap` metres before the named end of a piece. */
export const parkAt = (piece: Taxi, gap: number): OnLine | undefined => placeOnLine(piece.pts, pathLength(piece.pts) - gap);

/** The area of a stand is drawn around the middle of an aircraft, which is about this far from the end of its line. */
const MIDDLE = 15;

/** What a list of stands says about the one that a lead-in line ends at. */
export function listedStand(leadIn: Taxi, stands: readonly Stand[]): Stand | undefined {
  const middle = parkAt(leadIn, MIDDLE);
  return middle && standAt(stands, middle.at, middle.heading, leadIn.end);
}

/** How far from the ends the aircraft of a scenario stand. */
export const usualGap = (planes: readonly LatLon[], taxis: readonly Taxi[]): number => median(planes.flatMap((p) => parkedAt(p, taxis)?.gap ?? [])) ?? 0;

/** Whether an aircraft on a taxiway piece follows its direction on the way to a runway. Undefined if none leads there. */
export function leadsTo(net: Network, piece: Taxi, runway: LatLon): boolean | undefined {
  const target = nearestJunction(net, piece, runway);
  if (!target || piece.pts.length < 2) return undefined;
  const [first, last] = [firstOf(piece), lastOf(piece)].map((p) => findRoute(net, placeKey(p), target.key, 1)?.metres ?? Infinity);
  return first === last ? undefined : last < first;
}

/** Of those that are connected with the piece. */
function nearestJunction({ junctions, island }: Network, piece: Taxi, to: LatLon): Junction | undefined {
  const own = [...junctions.values()].filter((j) => island.get(j.ends[0].piece) === island.get(piece));
  return own.length > 0 ? own.reduce((a, b) => (distance(b, to) < distance(a, to) ? b : a)) : undefined;
}
