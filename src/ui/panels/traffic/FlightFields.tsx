import { typeOf, type Plane } from '../../../core/scenario/scenario.ts';
import type { Wishes } from '../../../core/traffic/candidates.ts';
import type { FlightRole, Proposal } from '../../../core/traffic/proposals.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { Cell } from '../../parts/buttons.tsx';
import { Field, TextField } from '../../parts/fields.tsx';
import { lights } from '../../parts/lists.tsx';
import type { FlightDraft } from '../../state/drafts.ts';
import { nextCallsign } from '../../traffic/drafts.ts';
import { lightsOf, roleOf } from '../../traffic/planes.ts';
import { airlinesHere, airportsServed, isAirport, isTrafficKnown, otherEnd, typesHere } from '../../traffic/proposals.ts';

interface FlightProps {
  role: FlightRole;
  draft: FlightDraft;
  proposal: Proposal | undefined;
  /** The flight that the new one takes everything else from. */
  like: Plane | undefined;
}

export const OtherFlight = ({ role, draft: { refused }, proposal }: FlightProps) =>
  proposal && (
    <div class="cells">
      <Cell
        icon="dice"
        caption="Other"
        name="Propose another flight"
        onClick={() => actions.setDraft(role, { refused: [...refused, { callsign: proposal.callsign, airport: proposal.airport.code }] })}
      />
    </div>
  );

/** Callsign, type and the airport at the other end. */
export function FlightFields({ role, draft: { wishes }, proposal, like }: FlightProps) {
  const wish = (key: keyof Wishes) => (text: string) => actions.setDraft(role, { wishes: { ...wishes, [key]: text.trim().toUpperCase() } });
  const airlines = airlinesHere();
  return (
    <>
      <div class="pair">
        <TextField
          caption="Callsign"
          label="Callsign"
          more={proposal && 'Or only the airline, like DLH'}
          value={wishes.callsign && (proposal?.callsign ?? wishes.callsign)}
          placeholder={proposal?.callsign ?? nextCallsign(like)}
          options={[...airlines.keys()]}
          note={(code) => airlines.get(code)!}
          onCommit={wish('callsign')}
        />
        <TextField caption="Type" label="Aircraft type" value={wishes.type} placeholder={proposal?.type ?? like?.plan?.type} options={typesHere()} onCommit={wish('type')} />
      </div>
      <OtherAirport role={role} value={wishes.airport} proposed={proposal?.airport} placeholder={proposal?.airport.code ?? (like && otherEnd(like, role))} onCommit={wish('airport')} />
    </>
  );
}

interface AirportProps {
  role: FlightRole;
  value: string;
  proposed: Proposal['airport'] | undefined;
  placeholder: string | undefined;
  onCommit: (code: string) => void;
}

function OtherAirport({ role, value, proposed, placeholder, onCommit }: AirportProps) {
  const airports = airportsServed();
  const [caption, label] = role === 'departure' ? ['To', 'Destination'] : ['From', 'Departure airport'];
  const choose = (text: string) => {
    const code = text.trim().toUpperCase();
    if (code === '' || !isTrafficKnown() || isAirport(code)) onCommit(code);
    else app.say(`No airport ${code} is known, so there is no route.`, 'error');
  };
  return (
    <TextField caption={caption} label={label} value={value} placeholder={placeholder} options={[...airports.keys()]} note={(code) => airports.get(code)!} onCommit={choose}>
      <span class="city">{proposed?.city}</span>
    </TextField>
  );
}

/** What isn't asked for: the way, and all else from a flight that is like the new one. */
export function Rest({ proposal, like }: FlightProps) {
  if (!proposal && !like) return <p class="hint">There is none like it yet, so fill in the rest afterwards.</p>;
  return (
    <>
      {proposal && (
        <Field caption="Route" label="Level and route of the flight plan" more="Over the airways of the package">
          <span class="route">
            FL{proposal.cruise / 100} {proposal.plan}
          </span>
        </Field>
      )}
      {like && (
        <Field caption="Like" label="The rest is like this one" more="Pseudo pilot, squawk, remarks and so on. All can be changed afterwards.">
          <button type="button" class="like" onClick={() => actions.showPlane(like)} {...lights(() => lightsOf(like))}>
            {like.callsign}
          </button>
          {!proposal && <LikeWhat plane={like} />}
        </Field>
      )}
    </>
  );
}

const LikeWhat = ({ plane }: { plane: Plane }) => (
  <span>
    {typeOf(plane)} {roleOf(plane) === 'arrival' ? `from ${plane.plan?.from ?? '–'}` : `to ${plane.plan?.to ?? '–'}`}
  </span>
);
