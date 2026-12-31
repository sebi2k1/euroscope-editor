import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { TextField } from '../../parts/fields.tsx';
import { asWholeOrNull } from '../../parts/numbers.ts';
import type { Drafts } from '../../state/drafts.ts';
import { draftRunway, draftSid, likeDeparture, newDeparture } from '../../traffic/drafts.ts';
import { sidFor } from '../../traffic/planes.ts';
import { isTrafficKnown } from '../../traffic/proposals.ts';
import { Heading } from '../parts.tsx';
import { FlightFields, OtherFlight, Rest } from './FlightFields.tsx';
import { OpenSidField, SidField } from './SidFields.tsx';

/** What the tool for departures will add. Empty fields say in grey what comes out. */
export function NewDeparture() {
  const { departure } = app.drafts;
  const [like, proposal] = [likeDeparture(), newDeparture()];
  const flight = { role: 'departure', draft: departure, like, proposal } as const;
  return (
    <>
      <Heading icon="departure" title="New departure">
        Click a stand or a taxiway
      </Heading>
      <OtherFlight {...flight} />
      <div class="form">
        {isTrafficKnown() ? (
          <OpenSidField runway={draftRunway() ?? ''} value={draftSid()} suited={proposal?.procedure} onChange={(runway, sid) => set({ runway, sid: sid?.id ?? null })} />
        ) : (
          <SidField any value={draftSid() ?? (like && sidFor(like))} onChange={({ id, runway }) => set({ runway, sid: id })} />
        )}
        <FlightFields {...flight} />
        <TextField caption="Start" label="Start minute" unit="min" value={String(departure.start ?? '')} placeholder="0" onCommit={asWholeOrNull((start) => set({ start }))} />
        <Rest {...flight} />
      </div>
      {app.scenarios.procedures.sids.length === 0 && <p class="hint">The .ese file has no SIDs for {app.scenarios.home}.</p>}
    </>
  );
}

const set = (change: Partial<Drafts['departure']>): void => actions.setDraft('departure', change);
