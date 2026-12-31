import { typeOf } from '../../../core/scenario/scenario.ts';
import { isTooClose, mayBeTooClose, type Arrival } from '../../../core/simulation/sequence.ts';
import * as actions from '../../actions.ts';
import { clock } from '../../format.ts';
import { lights, Section } from '../../parts/lists.tsx';
import { tip } from '../../parts/tip.tsx';
import { isRunway } from '../../traffic/airport.ts';
import { lightsOf } from '../../traffic/planes.ts';
import { isSelected } from '../../traffic/selection.ts';

/** Who arrives at a runway or a point, one after the other. */
export const Landings = ({ end, list, count }: { end: string; list: readonly Arrival[]; count?: number }) => (
  <Section title={isRunway(end) ? `Landing on ${end}` : `Arriving at ${end}`} icon="arrival" count={count}>
    <div class="columns landings" aria-hidden="true">
      <span>Time</span>
      <span />
      <span />
      <span {...tip('Miles behind the one ahead', 'When that one is at the end of its way')}>NM</span>
      <span {...tip('How much that can differ', 'Pilots fly some knots faster or slower than others')}>Range</span>
    </div>
    <ul class="list landings">
      {list.map((arrival) => (
        <Landing key={arrival.plane.id} arrival={arrival} />
      ))}
    </ul>
  </Section>
);

function Landing({ arrival }: { arrival: Arrival }) {
  const { plane: p, at, wake, gap } = arrival;
  const [least, most] = gap?.range() ?? [];
  const isClose = isTooClose(gap);
  return (
    <li class={isSelected(p) ? 'on' : undefined}>
      <button
        type="button"
        class={isClose ? 'close' : mayBeTooClose(gap) ? 'maybe' : undefined}
        onClick={() => actions.showMoment(momentOf(arrival), p, gap?.ahead)}
        {...lights(() => lightsOf(p))}
      >
        <span>{clock(at)}</span>
        <span class="arrival">{p.callsign}</span>
        <span>
          {typeOf(p)} {wake}
        </span>
        <span class="gap">
          {gap && (miles(gap.miles) || '–')}
          {isClose && ` < ${gap!.needed}`}
        </span>
        <span class="range">{(least !== undefined || most !== undefined) && `${miles(least)}–${miles(most)}`}</span>
      </button>
    </li>
  );
}

/** The second in which the one ahead is there, because the distance is that of this moment. The first one is shown a little before it lands. */
const momentOf = ({ plane, at, gap }: Arrival): number => (gap ? Math.max(at - gap.seconds, plane.start * 60) : at - 60);

/** From ten miles on, tenths say nothing any more. */
const miles = (n: number | undefined): string => n?.toFixed(n < 9.95 ? 1 : 0) ?? '';
