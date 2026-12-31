import { app } from '../../app.ts';
import { TextField } from '../../parts/fields.tsx';
import { setElevation, setMetar } from '../../traffic/setup.ts';
import { NeedsLayout } from '../parts.tsx';
import { Controllers } from './Controllers.tsx';
import { Holdings } from './Holdings.tsx';
import { Routes } from './Routes.tsx';
import { Runways } from './Runways.tsx';

/** What a scenario has besides its traffic. */
export function SetupPanel() {
  const { altitude, metar } = app.scenarios.traffic!;
  return (
    <NeedsLayout>
      <div class="form first">
        <TextField caption="Elevation" label="Elevation of the airport" more="Aircraft at this altitude are on the ground" unit="ft" value={String(altitude?.feet ?? '')} onCommit={setElevation} />
        <TextField caption="METAR" label="METAR" long value={metar?.text ?? ''} placeholder="None" onCommit={setMetar} />
      </div>
      <Runways />
      <Controllers />
      <Routes />
      <Holdings />
    </NeedsLayout>
  );
}
