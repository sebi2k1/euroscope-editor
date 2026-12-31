import type { ArrivalRoute } from '../../../core/traffic/arrival-routes.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { TextField } from '../../parts/fields.tsx';
import { asWholeOrNull } from '../../parts/numbers.ts';
import type { Drafts } from '../../state/drafts.ts';
import { draftWay, likeArrival, newArrival, nextArrival } from '../../traffic/drafts.ts';
import { inAir } from '../../traffic/placing.ts';
import { wayKey } from '../../traffic/ways.ts';
import { Heading } from '../parts.tsx';
import { FlightFields, OtherFlight, Rest } from './FlightFields.tsx';
import { WayField } from './WayField.tsx';

/** What the tool for arrivals will add. Empty fields say in grey what comes out. */
export function NewArrival() {
  const { arrival } = app.drafts;
  const way = draftWay();
  if (!way) return <p class="empty">No runway is known for {app.scenarios.home}</p>;
  const flight = { role: 'arrival', draft: arrival, like: likeArrival(false), proposal: newArrival() } as const;
  return (
    <>
      <Heading icon="arrival" title="New arrival">
        Click where it starts: on its way in, or on the runway
      </Heading>
      <OtherFlight {...flight} />
      <div class="form">
        <WayField value={way} onChange={choose} />
        <FlightFields {...flight} />
        <TextField
          caption="Start"
          label="Start minute"
          more="Empty: after the last one, by the usual time"
          unit="min"
          value={String(arrival.start ?? '')}
          placeholder={String(nextArrival(way.runway))}
          onCommit={asWholeOrNull((start) => set({ start }))}
        />
        <TextField
          caption="Altitude"
          label="Altitude at the start"
          more="Empty: like the others, but never above a 3° descent"
          unit="ft"
          value={String(arrival.altitude ?? '')}
          placeholder="Auto"
          onCommit={asWholeOrNull((altitude) => (altitude === null || inAir(altitude)) && set({ altitude }))}
        />
        <Rest {...flight} />
      </div>
    </>
  );
}

const set = (change: Partial<Drafts['arrival']>): void => actions.setDraft('arrival', change);

function choose(way: ArrivalRoute): void {
  set({ way: wayKey(way) });
  actions.showWay(way);
}
