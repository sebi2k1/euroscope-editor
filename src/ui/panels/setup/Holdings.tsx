import { app } from '../../app.ts';
import { Choices } from '../../parts/buttons.tsx';
import { Section } from '../../parts/lists.tsx';
import { setHolding } from '../../traffic/setup.ts';
import { Inline, Remove } from './parts.tsx';

export function Holdings() {
  const { holdings } = app.scenarios.traffic!;
  return (
    <Section title="Holdings" icon="rotate" count={holdings.length}>
      <ul class="setup">
        {holdings.map((h) => (
          <li key={h.line}>
            <Inline label={`Point of the holding at ${h.point}`} value={h.point} onCommit={(point) => setHolding(h, { point })} />
            <Inline label={`Inbound course at ${h.point}`} value={h.course} onCommit={(course) => setHolding(h, { course })} />
            <Choices label={`Turns at ${h.point}`} value={h.turn} options={[['-1', 'Left turns', { text: 'L' }], ['1', 'Right turns', { text: 'R' }]]} onChange={(turn) => setHolding(h, { turn })} />
            <Remove line={h.line} what={`the holding at ${h.point}`} />
          </li>
        ))}
        <li>
          <Inline label="New holding" value="" placeholder="+ Point" onCommit={(point) => setHolding(null, { point })} />
        </li>
      </ul>
    </Section>
  );
}
