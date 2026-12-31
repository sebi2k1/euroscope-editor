import { MILE } from '../geo/units.ts';
import type { Plane } from '../scenario/scenario.ts';
import type { Direction } from '../sector/runways.ts';
import { metresToGo, type Track } from './track.ts';
import { wakeMiles, wakeOf, type Scheme } from './wake.ts';

/** How arrivals follow each other to one runway, or to one point. */

export interface Rules {
  /** Nautical miles that two arrivals need between them in any case. */
  radar: number;
  scheme: Scheme;
  /** Minutes from one departure to the next on a runway. */
  between: number;
}

/** Nautical miles, or undefined if the aircraft hasn't appeared by then. */
type Miles = number | undefined;

/** The distance to the one ahead, when that is over the threshold. */
export interface Gap {
  ahead: Plane;
  seconds: number;
  miles: Miles;
  /** The same if the one ahead has a slow pilot and this one a fast one, and the other way round. Only worked out when asked. */
  range: () => [least: Miles, most: Miles];
  /** What it needs. Nothing for flights that don't land here: they can also be above each other. */
  needed: number;
}

/** Whether two arrivals come too close, if both fly as usual. */
export const isTooClose = (gap: Gap | undefined): boolean => gap?.miles !== undefined && gap.miles < gap.needed;

/** Whether they can come too close with a slow pilot ahead of a fast one. */
export function mayBeTooClose(gap: Gap | undefined): boolean {
  const [least] = gap?.range() ?? [];
  return least !== undefined && least < gap!.needed;
}

export interface Arrival {
  plane: Plane;
  /** The second in which it is over the threshold, or at its last point. */
  at: number;
  wake: string;
  /** The first one has none. */
  gap?: Gap;
}

/** An arrival as it usually flies, and with a slow and a fast pilot. */
export interface Inbound {
  plane: Plane;
  track: Track;
  lands: Direction | undefined;
  slow: () => Track;
  fast: () => Track;
}

/** Takes only arrivals that get to their end. */
export function sequenceOf(inbound: readonly Inbound[], rules: Rules): Arrival[] {
  const inOrder = inbound.toSorted((a, b) => a.track.arrival! - b.track.arrival!);
  return inOrder.map((own, i) => ({
    plane: own.plane,
    at: own.track.arrival!,
    wake: wakeOf(own.plane, rules.scheme),
    gap: i > 0 ? gapTo(inOrder[i - 1], own, rules) : undefined,
  }));
}

const gapTo = (ahead: Inbound, own: Inbound, rules: Rules): Gap => ({
  ahead: ahead.plane,
  seconds: own.track.arrival! - ahead.track.arrival!,
  miles: milesBetween(ahead.track, own.track),
  range: () => [milesBetween(ahead.slow(), own.fast()), milesBetween(ahead.fast(), own.slow())],
  needed: own.lands ? milesNeeded(ahead.plane, own.plane, rules) : 0,
});

function milesBetween(ahead: Track, own: Track): Miles {
  const metres = ahead.arrival === undefined ? undefined : metresToGo(own, ahead.arrival);
  return metres === undefined ? undefined : metres / MILE;
}

const milesNeeded = (ahead: Plane, own: Plane, { radar, scheme }: Rules): number => Math.max(radar, wakeMiles(wakeOf(ahead, scheme), wakeOf(own, scheme), scheme));
