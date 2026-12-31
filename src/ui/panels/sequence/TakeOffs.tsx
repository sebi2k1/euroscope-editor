import { typeOf, type Plane } from '../../../core/scenario/scenario.ts';
import type { Playback } from '../../../core/simulation/playback.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { clock } from '../../format.ts';
import { Icon } from '../../icons.tsx';
import { TextField } from '../../parts/fields.tsx';
import { lights, Section } from '../../parts/lists.tsx';
import { asNumber } from '../../parts/numbers.ts';
import { player } from '../../player.ts';
import { problemsOf, runwayFor, staysBecause } from '../../traffic/departures.ts';
import { lightsOf, onGround, roleOf, sidFor, wayName } from '../../traffic/planes.ts';
import { isSelected } from '../../traffic/selection.ts';

type TakeOffs = Pick<Playback, 'takeOffs'>;

export function TakingOff({ takeOffs }: TakeOffs) {
  const planes = app.scenarios.traffic!.planes.filter((p) => takeOffs.has(p.id));
  if (planes.length === 0) return null;
  const at = (p: Plane) => takeOffs.get(p.id)!;
  return (
    <Section title="Taking off" icon="departure" count={planes.length}>
      <div class="form first">
        <TextField
          caption="Every"
          label="Time between two take-offs"
          more="From the start minute on, for each runway. An arrival that is close goes first."
          unit="min"
          value={String(player.rules.between)}
          onCommit={asNumber((between) => player.setRules({ between }), 0.5, 60)}
        />
      </div>
      <ul class="list leaving">
        {planes
          .sort((a, b) => at(a) - at(b))
          .map((p) => (
            <TakeOff key={p.id} plane={p} at={at(p)} />
          ))}
      </ul>
    </Section>
  );
}

export function TakeOff({ plane: p, at }: { plane: Plane; at: number }) {
  const problems = problemsOf(p);
  const sign = problems.length > 0 ? 'warning' : sidFor(p) && 'checks';
  return (
    <li class={isSelected(p) ? 'on' : undefined}>
      <button type="button" class={problems.length > 0 ? 'maybe' : undefined} onClick={() => actions.showTakeOff(at, p)} {...lights(() => lightsOf(p))}>
        <span>{clock(at)}</span>
        <span class="departure">{p.callsign}</span>
        <span>{typeOf(p)}</span>
        <span>{runwayFor(p)}</span>
        <span>{wayName(p)}</span>
        {sign && <Icon name={sign} />}
      </button>
      {problems.map((text) => (
        <p key={text}>{text}</p>
      ))}
    </li>
  );
}

/** Departures that never leave, and why. */
export function Staying({ takeOffs }: TakeOffs) {
  const planes = app.scenarios.traffic!.planes.filter((p) => roleOf(p) === 'departure' && onGround(p) && !takeOffs.has(p.id));
  if (planes.length === 0) return null;
  return (
    <Section title="Staying at their stands" icon="aircraft" count={planes.length} open={false}>
      <ul class="list leaving">
        {planes.map((p) => (
          <li key={p.id} class={isSelected(p) ? 'on' : undefined}>
            <button type="button" onClick={() => actions.showPlane(p)} {...lights(() => lightsOf(p))}>
              <span />
              <span class="departure">{p.callsign}</span>
              <span>{typeOf(p)}</span>
              <span class="wide">{staysBecause(p)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
