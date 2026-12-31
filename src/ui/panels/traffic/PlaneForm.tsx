import { inOrder } from '../../../core/lists.ts';
import { planeLines } from '../../../core/scenario/edit.ts';
import type { Plane } from '../../../core/scenario/scenario.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { heading } from '../../format.ts';
import { Cell } from '../../parts/buttons.tsx';
import { TextField } from '../../parts/fields.tsx';
import { asNumber } from '../../parts/numbers.ts';
import { copyPlane, parkPlane, setPlan, setPlanes, setRequest, turnPlane } from '../../traffic/edits.ts';
import { inAir } from '../../traffic/placing.ts';
import { hasLanded, onGround, roleOf, sidFor } from '../../traffic/planes.ts';
import { setSid, setWay } from '../../traffic/routing.ts';
import { parkedAt, standing, standLines, standNames } from '../../traffic/stands.ts';
import { waysIn } from '../../traffic/ways.ts';
import { DeleteCell, Heading, Source } from '../parts.tsx';
import { Outcome } from '../sequence/Outcome.tsx';
import { FlightPlan } from './FlightPlan.tsx';
import { RenewCell } from './RenewCell.tsx';
import { ROLES } from './roles.ts';
import { SidField } from './SidFields.tsx';
import { Simulator } from './Simulator.tsx';
import { Speeds } from './Speeds.tsx';
import { WayField } from './WayField.tsx';

export function PlaneForm({ plane: p }: { plane: Plane }) {
  const { doc } = app.scenarios.current!;
  const role = roleOf(p);
  return (
    <>
      <Heading icon={ROLES[role].icon} title={p.callsign}>
        {role === 'arrival' && hasLanded(p) ? 'Arrival, landed' : ROLES[role].one}
        {p.plan && ` · ${p.plan.from || '–'} → ${p.plan.to || '–'}`}
      </Heading>
      <div class="cells">
        <Cell icon="same" caption="Copy" name="Add another one like it" onClick={() => copyPlane(p)} />
        <RenewCell planes={[p]} />
        {onGround(p) && <Cell icon="reverse" caption="Turn" name="Turn around" onClick={() => turnPlane(p, (p.heading + 180) % 360)} />}
        <Cell icon="target" caption="Show" name="Show it on the map" onClick={() => actions.showPlane(p)} />
        <DeleteCell />
      </div>
      <div class="form">
        <Identity plane={p} />
        {onGround(p) ? <Stand plane={p} /> : <Altitude plane={p} />}
        <Way plane={p} />
        <Request plane={p} />
      </div>
      <Outcome plane={p} />
      {role !== 'vehicle' && <Speeds plane={p} />}
      <FlightPlan plane={p} />
      <Simulator plane={p} />
      <Source doc={doc} lines={planeLines(doc, p)} />
    </>
  );
}

function Identity({ plane: p }: { plane: Plane }) {
  const types = inOrder(app.scenarios.traffic!.planes.map((other) => other.plan?.type ?? ''));
  return (
    <>
      <div class="pair">
        <TextField caption="Callsign" label="Callsign" focus value={p.callsign} onCommit={(callsign) => setPlanes([p], 'Change callsign', { callsign })} />
        <TextField caption="Type" label="Aircraft type" value={p.plan?.type ?? ''} options={types} onCommit={(type) => setPlan(p, 'type', type)} />
      </div>
      <div class="pair">
        <TextField
          caption="Start"
          label="Start minute"
          more="Minutes after the scenario starts"
          unit="min"
          value={String(p.start)}
          onCommit={asNumber((start) => setPlanes([p], 'Change start', { start }))}
        />
        <TextField caption="Squawk" label="Squawk" value={p.squawk} onCommit={(squawk) => setPlanes([p], 'Change squawk', { squawk })} />
      </div>
    </>
  );
}

const Stand = ({ plane: p }: { plane: Plane }) => (
  <div class="pair">
    <TextField
      caption="Stand"
      label="Stand or holding point"
      value={parkedAt(p)?.piece.end ?? ''}
      placeholder="None"
      options={standNames()}
      note={(name) => (standing().get(name) ?? []).filter((other) => other !== p).map((other) => other.callsign).join(' ')}
      where={standLines}
      onCommit={(name) => name.trim() !== '' && parkPlane(p, name)}
    />
    <TextField caption="Heading" label="Heading" unit="°" value={heading(p.heading)} onCommit={asNumber((degrees) => turnPlane(p, degrees), 0, 360)} />
  </div>
);

const Altitude = ({ plane: p }: { plane: Plane }) => (
  <TextField
    caption="Altitude"
    label="Altitude at the start"
    unit="ft"
    value={String(p.altitude)}
    onCommit={asNumber((altitude) => inAir(altitude) && setPlanes([p], 'Change altitude', { altitude }))}
  />
);

function Way({ plane: p }: { plane: Plane }) {
  const role = roleOf(p);
  if (role === 'departure') return <SidField value={sidFor(p)} onChange={(sid) => setSid(p, sid)} />;
  if (role !== 'arrival' || onGround(p)) return null;
  return <WayField value={waysIn().find((way) => way.flights.includes(p))} onChange={(way) => setWay(p, way)} />;
}

/** The altitude that it goes to by itself. */
const Request = ({ plane: p }: { plane: Plane }) => (
  <div class="pair">
    <TextField
      caption={roleOf(p) === 'arrival' ? 'Down to' : 'Climbs to'}
      label="Requested altitude"
      more="It goes there without being told"
      unit="ft"
      value={p.request?.altitude ?? ''}
      onCommit={(altitude) => setRequest(p, { altitude })}
    />
    <TextField
      caption="At"
      label="Point for the requested altitude"
      more="Empty: as soon as it can"
      value={p.request?.point ?? ''}
      placeholder="At once"
      options={p.route?.map((r) => r.name)}
      onCommit={(point) => setRequest(p, { point })}
    />
  </div>
);
