import { airportsIn, type Plan, type Plane } from '../../../core/scenario/scenario.ts';
import { app } from '../../app.ts';
import { Choices } from '../../parts/buttons.tsx';
import { Field, TextField } from '../../parts/fields.tsx';
import { Section } from '../../parts/lists.tsx';
import { setPlan } from '../../traffic/edits.ts';

export function FlightPlan({ plane }: { plane: Plane }) {
  const plan: Partial<Plan> = plane.plan ?? {};
  const airports = airportsIn(app.scenarios.traffic!);
  const set = (key: keyof Plan) => (value: string) => setPlan(plane, key, value);
  return (
    <Section title="Flight plan" icon="file">
      <div class="form">
        <div class="pair">
          <TextField caption="From" label="Departure airport" value={plan.from ?? ''} options={airports} onCommit={set('from')} />
          <TextField caption="To" label="Destination" value={plan.to ?? ''} options={airports} onCommit={set('to')} />
        </div>
        <div class="pair">
          <TextField caption="Level" label="Cruising altitude" unit="ft" value={plan.cruise ?? ''} onCommit={set('cruise')} />
          <Field caption="Rules" label="Flight rules">
            <Choices label="Flight rules" value={plan.rules ?? null} options={[['I', 'Instrument rules', { text: 'I' }], ['V', 'Visual rules', { text: 'V' }]]} onChange={set('rules')} />
          </Field>
        </div>
        <TextField caption="Route" label="Flight plan route" long value={plan.route ?? ''} onCommit={set('route')} />
        <TextField caption="Remarks" label="Remarks" value={plan.remarks ?? ''} onCommit={set('remarks')} />
      </div>
    </Section>
  );
}
