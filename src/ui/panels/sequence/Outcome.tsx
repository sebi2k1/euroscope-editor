import type { Plane } from '../../../core/scenario/scenario.ts';
import { Section } from '../../parts/lists.tsx';
import { cantPlay, playback } from '../../traffic/playing.ts';
import { Landings } from './Landings.tsx';
import { TakeOff } from './TakeOffs.tsx';

/** In the form of an aircraft: when it lands, with the ones ahead and behind, or when it takes off. */
export function Outcome({ plane }: { plane: Plane }) {
  if (cantPlay()) return null;
  const { arrivals, takeOffs } = playback();
  const takeOff = takeOffs.get(plane.id);
  if (takeOff !== undefined) {
    return (
      <Section title="Taking off" icon="departure">
        <ul class="list leaving">
          <TakeOff plane={plane} at={takeOff} />
        </ul>
      </Section>
    );
  }
  const found = [...arrivals].map(([end, list]) => ({ end, list, place: list.findIndex((a) => a.plane.id === plane.id) })).find(({ place }) => place >= 0);
  return found ? <Landings end={found.end} list={found.list.slice(Math.max(0, found.place - 1), found.place + 2)} /> : null;
}
