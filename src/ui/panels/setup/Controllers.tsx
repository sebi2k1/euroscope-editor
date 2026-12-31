import { app } from '../../app.ts';
import { Section } from '../../parts/lists.tsx';
import { setController } from '../../traffic/setup.ts';
import { Inline, Remove } from './parts.tsx';

/** Who controls the traffic, with the positions of the .ese to choose from. */
export function Controllers() {
  const { controllers } = app.scenarios.traffic!;
  const names = otherPositions();
  return (
    <Section title="Controllers" icon="radar" count={controllers.length}>
      <ul class="setup">
        {controllers.map((c) => (
          <li key={c.line}>
            <Inline label={`Callsign of ${c.callsign}`} value={c.callsign} options={names} onCommit={(callsign) => setController(c, { callsign })} />
            <Inline label={`Frequency of ${c.callsign}`} value={c.frequency} onCommit={(frequency) => setController(c, { frequency })} />
            <Remove line={c.line} what={c.callsign} />
          </li>
        ))}
        <li>
          <Inline label="New controller" value="" placeholder="+ Callsign" options={names} onCommit={(callsign) => setController(null, { callsign })} />
        </li>
      </ul>
    </Section>
  );
}

/** Those of the airport come first. */
function otherPositions(): string[] {
  const { home, traffic } = app.scenarios;
  const used = new Set(traffic!.controllers.map((c) => c.callsign));
  const names = (app.files.ese?.model.positions ?? []).map((p) => p.callsign).filter((name) => !used.has(name));
  const isHere = (name: string) => home !== undefined && name.startsWith(home);
  return [...names.filter(isHere), ...names.filter((name) => !isHere(name))];
}
