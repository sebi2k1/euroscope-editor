import { routePoints, routeText, type Plane } from '../../../core/scenario/scenario.ts';
import { Cell } from '../../parts/buttons.tsx';
import { TextField } from '../../parts/fields.tsx';
import { Section } from '../../parts/lists.tsx';
import { setDelay, setOwner, setPlanes } from '../../traffic/edits.ts';
import { pseudoPilots, roleOf } from '../../traffic/planes.ts';
import { routeFromPlan } from '../../traffic/routing.ts';

/** What the simulator does with an aircraft, and who controls it. */
export function Simulator({ plane: p }: { plane: Plane }) {
  const pilots = pseudoPilots();
  return (
    <Section title="Simulator" icon="route">
      <div class="form">
        <Route plane={p} />
        <TextField caption="Pilot" label="First pseudo pilot" value={p.pilot} placeholder="Nobody" options={pilots} onCommit={(pilot) => setPlanes([p], 'Change pseudo pilot', { pilot })} />
        <TextField caption="Seen by" label="Pseudo pilots who see it" more="ALL, or the callsign of one" value={p.owner} options={['ALL', ...pilots]} onCommit={(owner) => setOwner([p], owner)} />
        <div class="pair">
          <TextField caption="Taxi" label="Taxi speed" unit="kt" value={p.taxi} onCommit={(taxi) => setPlanes([p], 'Change taxi speed', { taxi })} />
          <TextField caption="Answers" label="Seconds until the pilot answers" more="The least and the most, like 1-2" unit="s" value={p.delay?.join('-') ?? ''} onCommit={(text) => setDelay(p, text)} />
        </div>
      </div>
    </Section>
  );
}

function Route({ plane: p }: { plane: Plane }) {
  const role = roleOf(p);
  const set = (text: string) => setPlanes([p], 'Change route', { route: text.trim() === '' ? null : routePoints(text.toUpperCase()) });
  return (
    <TextField
      caption="Route"
      label="Simulator route"
      more="The points it flies, each with an altitude if you like: OSTRA/5000. ILS26 lands on runway 26."
      long
      value={p.route ? routeText(p.route) : ''}
      placeholder="As in the flight plan"
      onCommit={set}
    >
      {role !== 'arrival' && (
        <Cell icon="apply" name="Take over the flight plan" more={role === 'departure' ? 'With the SID that leads there' : 'From where its route meets it'} onClick={() => routeFromPlan(p)} />
      )}
    </TextField>
  );
}
