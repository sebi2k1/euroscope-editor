import type { LineId } from '../files/linedoc.ts';
import { bearing, nearestOnSegment, towards } from '../geo/coords.ts';
import { MILE } from '../geo/units.ts';
import { addTo } from '../lists.ts';
import { performanceOf, type Speeds, type Table } from '../scenario/performance.ts';
import { isOnGround, landsOn, typeOf, type Plane, type Scenario } from '../scenario/scenario.ts';
import type { Direction } from '../sector/runways.ts';
import { usualVariation } from './airspeed.ts';
import { fly, ROLL_OUT, type Flight } from './fly.ts';
import { plannedDeparture, plannedFlight, type Mover, type Runways } from './planned-flight.ts';
import { sequenceOf, type Arrival, type Inbound, type Rules } from './sequence.ts';
import { secondAt, type Track } from './track.ts';
import { wakeOf } from './wake.ts';

/** Plays a whole scenario: who lands when and how far behind the one ahead, and who takes off in between. */

export interface Playback {
  /** Everyone who moves. */
  tracks: Map<LineId, Track>;
  /** By runway, or by the last point of those that don't land. */
  arrivals: Map<string, Arrival[]>;
  /** The second in which a departure begins to roll. */
  takeOffs: Map<LineId, number>;
  /** Seconds from the beginning to the end. */
  end: number;
  /** Types that no table has, and those that they fly like. */
  alike: Map<string, string>;
}

/** Nobody is followed for longer than this, in seconds. */
const LONGEST = 3 * 3600;
/** For so long at least those are followed that don't come here, in seconds. */
const AT_LEAST = 6 * 60;
/** A departure waits while an arrival is closer than this, and for some seconds after its landing. */
const CLOSE_METRES = 4 * MILE;
const CLEAR_AFTER = 50;
/** Two runways are one, in one direction or the other, if one begins this close to the centre line of the other. Parallel ones can be as close as 200 m. */
const SAME_RUNWAY_METRES = 80;

/** How fast the type of an aircraft flies, from the first table that has it. */
export const speedsOf = (p: Plane, tables: readonly Table[]): Speeds => performanceOf(typeOf(p).toUpperCase(), tables, wakeOf(p, 'ICAO') === 'L');

/** Flies everyone. What isn't in `tracks` stays where it is. The speeds are from the first table that has the type. */
export function play(s: Scenario, movers: readonly Mover[], runways: Runways, tables: readonly Table[], rules: Rules): Playback {
  const field: Airfield = { elevation: s.altitude?.feet ?? 0, runways, tables };
  const inAir = movers.filter((m) => !isOnGround(m.plane, s));
  const arriving = inAir.filter((m) => m.role === 'arrival').map((m) => flyArrival(m, field));
  const passing = inAir.filter((m) => m.role !== 'arrival');
  const leaving = movers.filter((m) => m.role === 'departure' && isOnGround(m.plane, s)).flatMap((m) => withRunway(m, runways));

  const takeOffs = takeOffsOf(leaving, arriving, rules.between);
  const end = Math.max(0, ...arriving.map((a) => a.until), ...[...takeOffs.values(), ...passing.map(startOf)].map((start) => start + AT_LEAST));
  const tracks = new Map(arriving.map((a) => [a.plane.id, a.track]));
  for (const m of leaving) tracks.set(m.plane.id, flyDeparture(m, takeOffs.get(m.plane.id)!, end, field));
  for (const m of passing) tracks.set(m.plane.id, flyPast(m, end, field));

  return { tracks, arrivals: arrivalsOf(arriving, rules), takeOffs, end, alike: alikeIn([...arriving, ...leaving, ...passing], tables) };
}

interface Airfield {
  elevation: number;
  runways: Runways;
  tables: readonly Table[];
}

const startOf = ({ plane }: { plane: Plane }): number => plane.start * 60;

function alikeIn(moving: readonly { plane: Plane }[], tables: readonly Table[]): Map<string, string> {
  const types = moving.map(({ plane }) => [typeOf(plane).toUpperCase(), speedsOf(plane, tables).like] as const);
  return new Map(types.filter(([type, like]) => type !== like));
}

interface Arriving extends Inbound {
  /** The runway or the point that it arrives at, if it gets there. */
  end: string | undefined;
  /** The second until which it is of interest. */
  until: number;
}

function flyArrival(mover: Mover, field: Airfield): Arriving {
  const { plane, path } = mover;
  const { rows } = speedsOf(plane, field.tables);
  const flight: Flight = { ...plannedFlight(mover, field.runways, field.elevation), rows };
  const flown = (faster: number) => fly(flight, field.elevation, flight.start + LONGEST, faster);
  const track = flown(0);
  const { arrival } = track;
  const knots = plane.variation ?? usualVariation(rows);
  return {
    plane,
    track,
    lands: flight.lands,
    end: arrival === undefined ? undefined : flight.lands ? landsOn(plane.route)! : path.at(-1)?.name,
    until: arrival === undefined ? flight.start + AT_LEAST : arrival + ROLL_OUT,
    slow: once(() => flown(-knots)),
    fast: once(() => flown(knots)),
  };
}

function once<T>(make: () => T): () => T {
  let made: { value: T } | undefined;
  return () => (made ??= { value: make() }).value;
}

function arrivalsOf(arriving: readonly Arriving[], rules: Rules): Map<string, Arrival[]> {
  const byEnd = new Map<string, Arriving[]>();
  for (const a of arriving) if (a.end) addTo(byEnd, a.end, a);
  return new Map([...byEnd].map(([end, inbound]) => [end, sequenceOf(inbound, rules)]));
}

type Outbound = Mover & { leaves: Direction };

function withRunway(mover: Mover, runways: Runways): Outbound[] {
  const leaves = mover.runway === undefined ? undefined : runways(mover.runway);
  return leaves ? [{ ...mover, leaves }] : [];
}

/** Departures follow one another when no arrival is in their way. */
function takeOffsOf(leaving: readonly Outbound[], arriving: readonly Arriving[], minutesBetween: number): Map<LineId, number> {
  const takeOffs = new Map<LineId, number>();
  const gone: { leaves: Direction; at: number }[] = [];
  for (const { plane, leaves } of leaving.toSorted((a, b) => a.plane.start - b.plane.start)) {
    const ahead = gone.findLast((d) => isSameRunway(d.leaves, leaves));
    const ready = Math.max(startOf({ plane }), ahead ? ahead.at + minutesBetween * 60 : 0);
    const at = afterLandings(ready, arriving.filter(({ lands }) => lands && isSameRunway(lands, leaves)));
    gone.push({ leaves, at });
    takeOffs.set(plane.id, at);
  }
  return takeOffs;
}

/** The first second from `ready` on in which no arrival is close. */
function afterLandings(ready: number, arriving: readonly Arriving[]): number {
  let at = ready;
  const landings = arriving.flatMap(({ track }) => (track.arrival === undefined ? [] : [{ track, arrival: track.arrival }]));
  for (const { track, arrival } of landings.sort((a, b) => a.arrival - b.arrival)) {
    if (at > secondAt(track, CLOSE_METRES) && at < arrival + CLEAR_AFTER) at = arrival + CLEAR_AFTER;
  }
  return at;
}

function isSameRunway(a: Direction, b: Direction): boolean {
  const course = bearing(a.from, a.to);
  return nearestOnSegment(b.from, towards(a.from, course + 180, 1000), towards(a.to, course, 1000)).metres < SAME_RUNWAY_METRES;
}

function flyDeparture(mover: Outbound, start: number, end: number, { elevation, runways, tables }: Airfield): Track {
  const flight = plannedDeparture(mover, runways, elevation, mover.leaves, start);
  return fly({ ...flight, rows: speedsOf(mover.plane, tables).rows }, elevation, Math.min(end, start + LONGEST));
}

function flyPast(mover: Mover, end: number, { elevation, runways, tables }: Airfield): Track {
  const flight = plannedFlight(mover, runways, elevation);
  return fly({ ...flight, rows: speedsOf(mover.plane, tables).rows }, elevation, Math.min(end, flight.start + LONGEST));
}
