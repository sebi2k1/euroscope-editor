import { MOST_VARIATION } from '../../../core/scenario/edit.ts';
import type { Performance, Phase } from '../../../core/scenario/performance.ts';
import type { Plane } from '../../../core/scenario/scenario.ts';
import { speedText } from '../../../core/scenario/speed-text.ts';
import { landingSpeed, usualVariation } from '../../../core/simulation/airspeed.ts';
import { app } from '../../app.ts';
import { level } from '../../format.ts';
import { Cell } from '../../parts/buttons.tsx';
import { Entry } from '../../parts/Entry.tsx';
import { TextField } from '../../parts/fields.tsx';
import { Section } from '../../parts/lists.tsx';
import { tip } from '../../parts/tip.tsx';
import { dropSpeeds, setPlanes, setSpeed } from '../../traffic/edits.ts';
import { roleOf } from '../../traffic/planes.ts';
import { fileOf, flownType, speedsOf } from '../../traffic/speeds.ts';

const PHASES: readonly (readonly [Phase, string])[] = [
  ['climb', 'Climb'],
  ['cruise', 'Level'],
  ['descent', 'Descent'],
];

/** How fast an aircraft flies. EuroScope has that for its type, and a scenario can have its own values. */
export function Speeds({ plane }: { plane: Plane }) {
  const { rows } = speedsOf(plane);
  return (
    <Section title="Speed" icon="speed" open={false}>
      <div class="form">
        <Variation planes={[plane]} value={plane.variation === null ? '' : String(plane.variation)} placeholder={`± ${usualVariation(rows)}`} />
      </div>
      {flownType(plane) !== '' && (
        <>
          <Whose plane={plane} />
          <SpeedTable plane={plane} rows={rows} />
          <p class="hint">
            Knots, or M for Mach. Lands at {Math.round(landingSpeed(rows))} kt, ⅔ of its lowest descent speed.
          </p>
        </>
      )}
    </Section>
  );
}

/** How much pilots differ from the speeds of their type. */
export const Variation = ({ planes, value, placeholder }: { planes: readonly Plane[]; value: string; placeholder?: string }) => (
  <TextField
    caption="Differs"
    label="How much its speed may differ"
    more={`By chance, 0 to ${MOST_VARIATION} knots. Empty: as usual in EuroScope.`}
    unit="kt"
    value={value}
    placeholder={placeholder}
    onCommit={(variation) => setPlanes(planes, 'Change difference in speed', { variation })}
  />
);

/** The type that the speeds are for, and where they come from. */
function Whose({ plane }: { plane: Plane }) {
  const type = flownType(plane);
  const { like, table } = speedsOf(plane);
  const { planes, performance } = app.scenarios.traffic!;
  const count = planes.filter((p) => flownType(p) === type).length;
  return (
    <div class="whose">
      <span>
        <b>{count > 1 ? `All ${count} ${type}` : type}</b>
        {` · ${like === type ? '' : `like ${like}, `}${fileOf(table) ?? 'set here'}`}
      </span>
      {performance.has(type) && <Cell icon="reset" name="Back to the usual speeds" more="Takes them out of the scenario" onClick={() => dropSpeeds(type)} />}
    </div>
  );
}

const SpeedTable = ({ plane, rows }: { plane: Plane; rows: Performance }) => (
  <table class={`speeds ${roleOf(plane)}`}>
    <thead>
      <tr>
        <th {...tip('Flight level', 'In between, the speed changes evenly')}>FL</th>
        {PHASES.map(([phase, name]) => (
          <th key={phase} class={phase}>
            {name}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map((row) => (
        <tr key={row.level}>
          <th>{level(row.level * 100)}</th>
          {PHASES.map(([phase, name]) => (
            <td key={phase} class={phase}>
              <Entry stays label={`${name} at FL${level(row.level * 100)}`} value={speedText(row[phase])} onCommit={(text) => setSpeed(plane, row.level, phase, text)} />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);
