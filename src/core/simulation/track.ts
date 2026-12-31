import { turnBetween, type LatLon } from '../geo/coords.ts';

/** An aircraft at one moment. */
export interface Sample extends LatLon {
  altitude: number;
  heading: number;
  /** Knots over the ground. */
  speed: number;
  /** Metres that it has flown. */
  flown: number;
}

export interface Track {
  start: number;
  samples: Sample[];
  /** The second in which it is over the threshold, or at its last point if it doesn't land. It has none if it didn't get there. */
  arrival?: number;
  /** Metres to there. */
  total: number;
}

/** Seconds from one sample to the next. */
export const STEP = 2;

/** The aircraft at a moment, or undefined while it isn't there. */
export function sampleAt({ start, samples }: Track, seconds: number): Sample | undefined {
  const at = (seconds - start) / STEP;
  if (at < 0 || at > samples.length - 1) return undefined;
  const [a, b] = [samples[Math.floor(at)], samples[Math.ceil(at)]];
  const part = at % 1;
  const mix = (key: keyof Sample) => a[key] + (b[key] - a[key]) * part;
  const heading = (a.heading + turnBetween(a.heading, b.heading) * part + 360) % 360;
  return { lat: mix('lat'), lon: mix('lon'), altitude: mix('altitude'), speed: mix('speed'), flown: mix('flown'), heading };
}

/** Metres that it has left to the end of its way, or undefined while it isn't there. */
export const metresToGo = (track: Track, seconds: number): number | undefined => {
  const now = track.arrival !== undefined && seconds >= track.arrival ? track.total : sampleAt(track, seconds)?.flown;
  return now === undefined ? undefined : Math.max(0, track.total - now);
};

/** The second from which on it has less than these metres to go. */
export const secondAt = (track: Track, metres: number): number => track.start + Math.max(0, track.samples.findIndex((s) => s.flown >= track.total - metres)) * STEP;
