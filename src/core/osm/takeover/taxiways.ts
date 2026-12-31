import { bearing, distance, placeKey, type LatLon } from '../../geo/coords.ts';
import { headingAt, type Lines, type Near } from '../../geo/lines.ts';
import { partOf, pathLength, placeAt } from '../../geo/path.ts';
import { addTo } from '../../lists.ts';
import type { OsmItem } from '../items.ts';
import { angleBetweenLines, gapsOf, missingStretches, ON, SAME_LINE } from '../nearness.ts';
import { firstName } from './names.ts';
import { endOf, hasEnd, isLane, type Part, type Plan } from './plan.ts';

/** A stretch this short isn't added when most of the taxiway is there. */
const LEAST = 10;

/** Adds what is missing of a taxiway. `before` are the lines that were there before anything was taken over. */
export function addTaxiway(plan: Plan, before: Lines<{ pts: readonly LatLon[] }>, { pts, ref }: OsmItem): boolean {
  const length = pathLength(pts);
  const missing = missingStretches(pts, before);
  const isAllMissing = missing.some(([from, to]) => from === 0 && to >= length - 0.01);
  // Other taxiways that it meets or crosses cut it into pieces. Only those beside it are the same one.
  const isThere = ({ at, way }: { at: LatLon; way: number }) => plan.near(at, SAME_LINE).some((near) => near.metres < ON || isBeside(near, at, way));
  const isWanted = ([from, to]: [number, number]) => {
    if (missing.length === 0) return to - from >= LEAST;
    return isAllMissing || missing.some(([start, end]) => from <= end && to >= start);
  };
  const stretches = gapsOf(pts, isThere, 2).filter(isWanted);
  const courses = stretches.map(([from, to]) => partOf(pts, meetingPoint(plan, pts, from, 0), meetingPoint(plan, pts, to, length)));
  return courses.filter((course) => draw(plan, course, firstName(ref))).length > 0;
}

/** Whether another line runs beside a place in the same direction, instead of ending before it or crossing. */
function isBeside(near: Near<Part>, p: LatLon, way: number): boolean {
  const heading = headingAt(near);
  if (angleBetweenLines(way, heading) >= 30) return false;
  return !hasEnd(near.line, near.at) || angleBetweenLines(bearing(near.at, p), heading) > 45;
}

/** Where a line, followed from one place towards one of its ends, is closest to the network. In metres from its start. */
function meetingPoint(plan: Plan, pts: readonly LatLon[], from: number, end: number): number {
  let [best, least] = [from, Infinity];
  const steps = Math.ceil(Math.abs(end - from));
  for (let n = 0; n <= steps; n++) {
    const metres = steps === 0 ? from : from + ((end - from) * n) / steps;
    const away = plan.near(placeAt(pts, metres), SAME_LINE)[0]?.metres ?? Infinity;
    if (away < least) [best, least] = [metres, away];
    if (least < ON || away > least + 1) break;
  }
  return best;
}

/** Adds a taxiway, joined where it begins and where it ends. */
function draw(plan: Plan, course: readonly LatLon[], name: string): boolean {
  if (course.length < 2) return false;
  const pts = [...course];
  for (const i of [0, pts.length - 1]) {
    const isWhereAircraftPark = (part: Part) => part.stand !== undefined && distance(part.pts[0], pts[i]) >= SAME_LINE;
    pts[i] = plan.joint(pts[i], SAME_LINE, (part) => !isWhereAircraftPark(part)) ?? pts[i];
  }
  return plan.add({ name, speed: '', flag: 1, end: '', pts });
}

/** How far a new piece may go on along other taxiways until it is connected, in metres. */
const DETOUR = 200;

/** Lets new pieces that aren't connected go on along other taxiways of OpenStreetMap that aren't there either. */
export function connectLoose(plan: Plan, taxiways: readonly OsmItem[]): void {
  const links = linksOf(taxiways);
  for (const group of looseGroups(plan)) {
    const { course, name } = wayOut(plan, group, links);
    draw(plan, course, name);
  }
}

/** A place that a taxiway goes on to. */
interface Link {
  at: LatLon;
  ref: string;
}

function linksOf(taxiways: readonly OsmItem[]): Map<string, Link[]> {
  const links = new Map<string, Link[]>();
  for (const { pts, ref } of taxiways) {
    for (let i = 1; i < pts.length; i++) {
      addTo(links, placeKey(pts[i - 1]), { at: pts[i], ref });
      addTo(links, placeKey(pts[i]), { at: pts[i - 1], ref });
    }
  }
  return links;
}

/** Groups of new pieces that nothing connects to those of the file. */
function looseGroups(plan: Plan): Set<Part>[] {
  if (plan.parts.size === 0) return [];
  const seen = new Set<Part>();
  const groups: Set<Part>[] = [];
  for (const start of plan.fresh) {
    if (seen.has(start)) continue;
    // The set grows while it is walked through.
    const group = new Set([start]);
    for (const part of group) for (const other of plan.meeting(part)) group.add(other);
    for (const part of group) seen.add(part);
    if (![...group].some((part) => part.of)) groups.push(group);
  }
  return groups;
}

interface Reached extends Link {
  metres: number;
  from?: string;
}

/** The shortest way along taxiways from a group to the rest of the network, from its far end, with the name of the last one that has any. */
function wayOut(plan: Plan, group: ReadonlySet<Part>, links: ReadonlyMap<string, Link[]>): { course: LatLon[]; name: string } {
  const reached = new Map<string, Reached>();
  for (const part of group) for (const at of [part.pts[0], endOf(part)]) reached.set(placeKey(at), { at, metres: 0, ref: '' });
  const open = new Set(reached.keys());
  let best: { key: string; cost: number } | undefined;
  while (open.size > 0) {
    const key = [...open].reduce((a, b) => (reached.get(b)!.metres < reached.get(a)!.metres ? b : a));
    open.delete(key);
    const { at, metres } = reached.get(key)!;
    if (metres > Math.min(DETOUR, best?.cost ?? Infinity)) break;
    const lane = plan.near(at, SAME_LINE).find(({ line }) => isLane(line) && !group.has(line));
    // Rather a little further than across the grass.
    const cost = lane ? metres + 3 * lane.metres : Infinity;
    if (cost < (best?.cost ?? Infinity)) best = { key, cost };
    for (const next of links.get(key) ?? []) {
      const total = metres + distance(at, next.at);
      if (total >= (reached.get(placeKey(next.at))?.metres ?? Infinity)) continue;
      reached.set(placeKey(next.at), { ...next, metres: total, from: key });
      open.add(placeKey(next.at));
    }
  }
  const way: Reached[] = [];
  for (let stop = best && reached.get(best.key); stop; stop = stop.from === undefined ? undefined : reached.get(stop.from)) way.push(stop);
  return { course: way.map(({ at }) => at), name: way.map(({ ref }) => firstName(ref)).find((name) => name !== '') ?? '' };
}
