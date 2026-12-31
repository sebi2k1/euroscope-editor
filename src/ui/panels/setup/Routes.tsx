import { inOrder } from '../../../core/lists.ts';
import { routeText } from '../../../core/scenario/scenario.ts';
import type { Procedure } from '../../../core/sector/procedures.ts';
import { app } from '../../app.ts';
import { Icon } from '../../icons.tsx';
import { Section } from '../../parts/lists.tsx';
import { tip } from '../../parts/tip.tsx';
import { addRoutes } from '../../traffic/setup.ts';
import { Remove } from './parts.tsx';

/** A longer list begins folded away. */
const LONG = 30;

export function Routes() {
  const { traffic, procedures } = app.scenarios;
  const { routes } = traffic!;
  const known = new Set(routes.map((r) => r.name));
  const others = [...procedures.sids, ...procedures.stars].filter((p) => !known.has(p.name));
  return (
    <Section title="Routes to assign" icon="route" count={routes.length} open={routes.length < LONG}>
      <p class="hint">Pseudo pilots give them to an aircraft by name.</p>
      <ul class="setup">
        {routes.map(({ line, name, points }) => (
          <li key={line}>
            <span>{name}</span>
            <span class="wide" title={routeText(points)}>
              {routeText(points)}
            </span>
            <Remove line={line} what={name} />
          </li>
        ))}
      </ul>
      {others.length > 0 && (
        <div class="adding">
          <AddOne procedures={others} />
          <AddSids sids={others.filter((p) => p.kind === 'SID')} />
        </div>
      )}
    </Section>
  );
}

function AddOne({ procedures }: { procedures: readonly Procedure[] }) {
  const add = (list: HTMLSelectElement) => {
    const chosen = procedures.find((p) => String(p.id) === list.value);
    list.value = '';
    if (chosen) addRoutes([chosen], chosen.name);
  };
  return (
    <select aria-label="Add a SID or STAR" value="" onChange={(e) => add(e.currentTarget)}>
      <option value="">+ SID or STAR</option>
      {[...Map.groupBy(procedures, (p) => `${p.kind} ${p.runway}`)].map(([title, group]) => (
        <optgroup key={title} label={title}>
          {group.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/** All of a runway at once. */
const AddSids = ({ sids }: { sids: readonly Procedure[] }) => (
  <div class="choices">
    {inOrder(sids.map((p) => p.runway)).map((runway) => (
      <button
        key={runway}
        type="button"
        aria-label={`Add all SIDs of runway ${runway}`}
        onClick={() => addRoutes(sids.filter((p) => p.runway === runway), `the SIDs of ${runway}`)}
        {...tip(`Add all SIDs of runway ${runway}`)}
      >
        <Icon name="add" />
        {runway}
      </button>
    ))}
  </div>
);
