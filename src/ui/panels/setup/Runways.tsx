import { bearing } from '../../../core/geo/coords.ts';
import { MAX_ILS } from '../../../core/scenario/scenario.ts';
import { app } from '../../app.ts';
import { heading } from '../../format.ts';
import { Icon } from '../../icons.tsx';
import { Section } from '../../parts/lists.tsx';
import { tip } from '../../parts/tip.tsx';
import { directionsHere } from '../../traffic/airport.ts';
import { addRunway } from '../../traffic/setup.ts';
import { Remove } from './parts.tsx';

/** The runways that the simulator lands on. */
export function Runways() {
  const { ils } = app.scenarios.traffic!;
  const others = ils.length < MAX_ILS ? directionsHere().filter((d) => !ils.some((i) => i.runway === d.runway)) : [];
  return (
    <Section title="Runways for landing" icon="runway" count={ils.length}>
      <ul class="setup">
        {ils.map((i) => (
          <li key={i.line}>
            <span>{i.runway}</span>
            <span class="wide">{i.far && `${heading(bearing(i, i.far))}° true`}</span>
            <Remove line={i.line} what={`runway ${i.runway}`} />
          </li>
        ))}
      </ul>
      {others.length > 0 && (
        <div class="choices add">
          {others.map((direction) => (
            <button key={direction.runway} type="button" aria-label={`Add runway ${direction.runway}`} onClick={() => addRunway(direction)} {...tip(`Add runway ${direction.runway}`, `EuroScope takes up to ${MAX_ILS}`)}>
              <Icon name="add" />
              {direction.runway}
            </button>
          ))}
        </div>
      )}
    </Section>
  );
}
