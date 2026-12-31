import type { LatLon } from '../../core/geo/coords.ts';
import type { Plane } from '../../core/scenario/scenario.ts';
import { play, type Playback } from '../../core/simulation/playback.ts';
import { isTooClose } from '../../core/simulation/sequence.ts';
import { sampleAt, type Sample } from '../../core/simulation/track.ts';
import { app } from '../app.ts';
import { player } from '../player.ts';
import { direction } from './airport.ts';
import { runwayFor } from './departures.ts';
import { kept } from './kept.ts';
import { pathOf, roleOf } from './planes.ts';
import { speedTables } from './speeds.ts';

/** What the simulator would do with the scenario as it is now, if nobody says anything. */
export function playback(): Playback {
  const { rules } = player;
  return kept(`playback ${app.tables.speeds?.path} ${Object.values(rules).join(' ')}`, () => {
    const s = app.scenarios.traffic!;
    const movers = s.planes.map((plane) => ({ plane, role: roleOf(plane), path: pathOf(plane), runway: runwayFor(plane) }));
    return play(s, movers, direction, speedTables(), rules);
  });
}

/** Why there is nothing to play. */
export const cantPlay = (): string | false => (app.scenarios.missingLayout !== null ? `Needs the ground layout of ${app.scenarios.missingLayout}` : playback().end === 0 && 'Nothing moves here');

player.length = () => (cantPlay() ? 0 : playback().end);

const landings = () => [...playback().arrivals.values()].flat();

/** All that arrivals fly over on their way here. */
export const waysFlown = (): LatLon[] => landings().flatMap((a) => playback().tracks.get(a.plane.id)!.samples);

/** How many arrivals come too close to the one ahead. */
export const tooClose = (): number => (cantPlay() ? 0 : landings().filter((a) => isTooClose(a.gap)).length);

/** An aircraft as the map shows it: where the scenario puts it, or where it is by now. */
export interface Shown {
  plane: Plane;
  at: LatLon;
  heading: number;
  /** While it moves. */
  sample?: Sample;
}

export function shown(): Shown[] {
  const { planes } = app.scenarios.traffic!;
  const { time } = player;
  const here = (plane: Plane): Shown => ({ plane, at: plane, heading: plane.heading });
  if (time === null) return planes.map(here);
  const { tracks } = playback();
  return planes.flatMap((plane) => {
    const track = tracks.get(plane.id);
    const sample = track && sampleAt(track, time);
    if (sample) return { plane, at: sample, heading: sample.heading, sample };
    // A departure waits at its stand. An arrival isn't there before its time, nor after its landing.
    return time >= plane.start * 60 && (!track || time < track.start) ? here(plane) : [];
  });
}
