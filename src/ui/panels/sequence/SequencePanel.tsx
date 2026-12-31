import { byName } from '../../../core/lists.ts';
import type { Scheme } from '../../../core/simulation/wake.ts';
import { app } from '../../app.ts';
import { baseName } from '../../disk/found.ts';
import { Icon } from '../../icons.tsx';
import { Choices } from '../../parts/buttons.tsx';
import { Field, TextField } from '../../parts/fields.tsx';
import { asNumber } from '../../parts/numbers.ts';
import { player } from '../../player.ts';
import { isRunway } from '../../traffic/airport.ts';
import { cantPlay, playback } from '../../traffic/playing.ts';
import { flownType } from '../../traffic/speeds.ts';
import { Heading, MissingLayout } from '../parts.tsx';
import { Landings } from './Landings.tsx';
import { Staying, TakingOff } from './TakeOffs.tsx';

/** Who lands and who takes off when, how far apart, and with which SID, as long as nobody gives an instruction. */
export function SequencePanel() {
  if (app.scenarios.missingLayout !== null) return <MissingLayout />;
  const why = cantPlay();
  if (why) {
    return (
      <p class="empty">
        <Icon name="info" /> {why}
      </p>
    );
  }
  const { arrivals, takeOffs, alike } = playback();
  const ends = [...arrivals].sort(([a], [b]) => Number(isRunway(b)) - Number(isRunway(a)) || byName(a, b));
  return (
    <>
      <Heading icon="sequence" title="Sequence">
        If nobody gives an instruction. No wind, no taxiing.
      </Heading>
      <div class="form">
        <Distances />
      </div>
      {ends.map(([end, list]) => (
        <Landings key={end} end={end} list={list} count={list.length} />
      ))}
      <TakingOff takeOffs={takeOffs} />
      <Staying takeOffs={takeOffs} />
      <Sources alike={alike} />
    </>
  );
}

/** What two arrivals need between them. */
function Distances() {
  const { radar, scheme } = player.rules;
  return (
    <>
      <TextField caption="Radar" label="Radar minimum" more="The least distance between two arrivals" unit="NM" value={String(radar)} onCommit={asNumber((miles) => player.setRules({ radar: miles }), 0, 100)} />
      <Field caption="Wake" label="Wake turbulence" more="More distance behind heavier aircraft">
        <Choices
          label="Wake turbulence"
          value={scheme}
          options={[
            ['ICAO', 'ICAO categories: J, H, M and L', { text: 'ICAO' }],
            ['RECAT-EU', 'RECAT-EU categories: A to F', { text: 'RECAT-EU' }],
          ]}
          onChange={(chosen) => player.setRules({ scheme: chosen as Scheme })}
        />
      </Field>
    </>
  );
}

/** Where the speeds are from. */
function Sources({ alike }: { alike: ReadonlyMap<string, string> }) {
  const { planes, performance } = app.scenarios.traffic!;
  const { speeds } = app.tables;
  const own = [...new Set(planes.map(flownType))].filter((type) => performance.has(type));
  return (
    <p class="hint">
      Speeds: {speeds ? baseName(speeds.path) : 'VATSIM’s public table'}
      {own.length > 0 && `, ${own.join(' ')} as set here`}
      {[...alike].map(([type, like]) => `, ${type || 'no type'} like ${like}`)}
    </p>
  );
}
