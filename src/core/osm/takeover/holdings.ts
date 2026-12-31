import { isSamePlace, nearestOnSegment, type LatLon } from '../../geo/coords.ts';
import { halfwayAlong } from '../../geo/path.ts';
import type { Runway } from '../../sector/sct.ts';
import type { OsmItem } from '../items.ts';
import { SAME_PLACE } from '../nearness.ts';
import { endOf, isLane, type Part, type Plan } from './plan.ts';

/** Splits a taxiway at a holding point, whose name belongs to the piece that comes from the taxiways, not to the one that goes on to the runway. */
export function addHolding(plan: Plan, runways: readonly Runway[], item: OsmItem): boolean {
  const at = plan.joint(halfwayAlong(item.pts), SAME_PLACE, isLane);
  if (!at) return false;
  const meeting = () => plan.endingAt(at).filter(isLane);
  const isFree = ({ end, holding }: Part) => end === '' && holding === undefined;
  if (meeting().some((part) => !isFree(part) && isSamePlace(endOf(part), at))) return false;
  plan.cut(at);
  const isFromHere = ({ pts }: Part) => isSamePlace(pts[0], at);
  const toRunway = (part: Part) => metresToRunway(isFromHere(part) ? endOf(part) : part.pts[0], runways);
  const [part] = meeting().filter(isFree).sort((a, b) => toRunway(b) - toRunway(a));
  if (!part) return false;
  const turned = isFromHere(part) && { pts: part.pts.toReversed(), turned: !part.turned };
  plan.change(part, { ...turned, holding: /ils/i.test(item.tags.get('holding_position:type') ?? '') ? 'far' : 'near' });
  return true;
}

const metresToRunway = (p: LatLon, runways: readonly Runway[]): number => Math.min(...runways.map(({ ends: [a, b] }) => nearestOnSegment(p, a, b).metres));
