import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { withoutEnding } from '../../disk/found.ts';
import { Cell } from '../../parts/buttons.tsx';
import { Section } from '../../parts/lists.tsx';
import { roleOf } from '../../traffic/planes.ts';
import { Heading, MissingLayout } from '../parts.tsx';
import { PlaneList } from './PlaneList.tsx';
import { ROLE_NAMES, ROLES } from './roles.ts';

/** All traffic of the scenario. */
export function Overview() {
  const { current, traffic, home } = app.scenarios;
  const { planes } = traffic!;
  const groups = Map.groupBy(planes, roleOf);
  const lastStart = Math.max(0, ...planes.map((p) => p.start));
  return (
    <>
      <Heading icon="aircraft" title={withoutEnding(current!.name)}>
        {home ?? 'No airport'} · {planes.length} aircraft{lastStart > 0 && ` · ${lastStart} min`}
      </Heading>
      <MissingLayout />
      <div class="cells">
        <Cell icon="same" caption="Copy" name="Go on under another name" more="What isn’t saved yet goes along. The old file stays as it is." onClick={() => actions.copyScenario(current!)} />
        <Cell icon="add" caption="New" name="New scenario" more={app.airports.code ? `For ${app.airports.code}, without traffic` : undefined} onClick={actions.newScenario} />
      </div>
      {planes.length === 0 && <p class="hint">No traffic yet. Add some with D and A.</p>}
      {ROLE_NAMES.filter((role) => groups.has(role)).map((role) => (
        <Section key={role} title={ROLES[role].many} icon={ROLES[role].icon} count={groups.get(role)!.length}>
          <PlaneList planes={groups.get(role)!} />
        </Section>
      ))}
    </>
  );
}
