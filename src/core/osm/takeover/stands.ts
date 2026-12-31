import { distance, middleOf, snap, type LatLon } from '../../geo/coords.ts';
import type { Lines } from '../../geo/lines.ts';
import { partOf, pathLength, placeAt } from '../../geo/path.ts';
import type { Taxi } from '../../sector/ese.ts';
import { namesOf, type OsmItem } from '../items.ts';
import { bare } from '../names.ts';
import { ON, SAME_LINE, SAME_PLACE } from '../nearness.ts';
import { firstName } from './names.ts';
import { endOf, hasEnd, isLane, SAME_POINT, type Plan } from './plan.ts';

/** How far away the taxiway may be that a stand is connected to, in metres. */
const REACH = 150;
/** A place closer than this to the taxiway is no stand. */
const LEAST_WAY_IN = 15;

/** Adds a stand with the way to it. `taxiways` are those of OpenStreetMap. */
export function addStand(plan: Plan, taxiways: Lines<OsmItem>, item: OsmItem): boolean {
  const stand = firstName(item.ref);
  const pts = wayIn(plan, taxiways, item);
  // An end point needs a name.
  if (stand === '' || !isWayIn(pts)) return false;
  const names = namesOf(item.ref).map(bare);
  const isThere = plan.near(endOf({ pts }), SAME_PLACE).some(({ line }) => line.stand !== undefined && names.includes(bare(line.stand)));
  return !isThere && plan.add({ name: '', speed: '', flag: 1, end: '', pts, stand });
}

/** Moves a stand to where OpenStreetMap has it, with the way in. One that another piece ends at stays. */
export function moveStand(plan: Plan, taxiways: Lines<OsmItem>, piece: Taxi, item: OsmItem): boolean {
  const [part, more] = plan.parts.get(piece) ?? [];
  if (!part || more || plan.all().some((other) => other !== part && hasEnd(other, endOf(part)))) return false;
  const pts = wayIn(plan, taxiways, item).map(snap);
  if (!isWayIn(pts)) return false;
  plan.change(part, { pts, moved: true });
  plan.cut(pts[0]);
  return true;
}

const isWayIn = (pts: readonly LatLon[]): boolean => pts.length > 1 && pathLength(pts) >= LEAST_WAY_IN;

const isByLane = (plan: Plan, p: LatLon, within: number): boolean => plan.near(p, within).some(({ line }) => isLane(line));

/** The way from the nearest taxiway to the place where aircraft stop. Only that place if no taxiway is near. */
function wayIn(plan: Plan, taxiways: Lines<OsmItem>, item: OsmItem): LatLon[] {
  const line = afterTaxiway(plan, lineTo(plan, taxiways, item));
  const joint = plan.joint(line[0], REACH, isLane);
  if (!joint || distance(joint, endOf({ pts: line })) < SAME_POINT) return line;
  const isAtStart = line.length > 1 && distance(joint, line[0]) <= SAME_LINE;
  return [joint, ...(isAtStart ? line.slice(1) : line)];
}

/** The line that leads to a stand. Most end where the nose wheel stops, but some are drawn the other way. */
function lineTo(plan: Plan, taxiways: Lines<OsmItem>, { pts, closed }: OsmItem): LatLon[] {
  if (closed) return [middleOf(pts)];
  const end = endOf({ pts });
  if (pathLength(pts) < SAME_POINT) return [end];
  const isTurned = (within: number) => !isByLane(plan, pts[0], within) && isByLane(plan, end, within);
  // From further away, that only counts if the taxiway where the line begins isn't just missing here.
  return isTurned(SAME_LINE) || (isTurned(REACH) && !taxiways.has(pts[0], SAME_LINE)) ? pts.toReversed() : pts;
}

/** Leaves out what goes along a taxiway. */
function afterTaxiway(plan: Plan, line: LatLon[]): LatLon[] {
  const length = pathLength(line);
  for (let metres = length - SAME_POINT; metres > 0; metres--) {
    if (isByLane(plan, placeAt(line, metres), ON)) return partOf(line, metres, length);
  }
  return line;
}
