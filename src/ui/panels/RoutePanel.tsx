import { inOrder } from '../../core/lists.ts';
import { pieceTitle, taxiwayOf } from '../../core/sector/names.ts';
import type { Network } from '../../core/sector/network.ts';
import { drivingTime, obstacleBetween, routePlaces, stretchesOf, type Route, type RouteLeg } from '../../core/sector/route.ts';
import * as actions from '../actions.ts';
import { app } from '../app.ts';
import { clock, metres } from '../format.ts';
import { Icon } from '../icons.tsx';
import { Cell, Choices } from '../parts/buttons.tsx';
import { Field, TextField } from '../parts/fields.tsx';
import { lights } from '../parts/lists.tsx';
import { tip } from '../parts/tip.tsx';
import type { RouteEnd } from '../state/route-test.ts';

/** Tries out how one gets from one place to another. */
export function RoutePanel() {
  const network = app.airports.here?.network;
  if (!network || network.taxis.length === 0) return <p class="empty">No ground network here</p>;
  return (
    <>
      <div class="form">
        <PlaceField end="from" caption="From" network={network} />
        <PlaceField end="to" caption="To" network={network} />
        <Vehicle />
      </div>
      <Result network={network} />
      <p class="hint">Shortest way, like EuroScope’s simulator. Pieces join only where their ends have the same coordinates.</p>
    </>
  );
}

function PlaceField({ end, caption, network }: { end: RouteEnd; caption: string; network: Network }) {
  const { route } = app;
  const places = routePlaces(network);
  const names = inOrder(places.keys());
  const choose = (text: string) => {
    const wanted = text.trim().toLowerCase();
    if (wanted === '') return actions.setRoute({ [end]: null });
    const name = names.find((n) => n.toLowerCase() === wanted) ?? names.find((n) => n.toLowerCase().startsWith(wanted));
    if (name === undefined) app.say(`No stand, holding point or exit is called “${text}”.`, 'error');
    else actions.setRoute({ [end]: places.get(name)!.key });
  };
  const key = route[end];
  return (
    <TextField
      caption={caption}
      label={caption}
      value={key === null ? '' : (names.find((n) => places.get(n)!.key === key) ?? junctionName(network, key))}
      placeholder="Stand, holding point or exit"
      options={names}
      where={(name) => [places.get(name)!.pts]}
      onCommit={choose}
    >
      <Cell icon="target" name={`Pick ${caption.toLowerCase()} on the map`} on={route.picking === end} onClick={() => actions.setRoute({ picking: route.picking === end ? null : end })} />
    </TextField>
  );
}

function junctionName({ junctions }: Network, key: string): string {
  const names = new Set(junctions.get(key)?.ends.map((e) => e.piece.name));
  return names.size > 0 ? `Junction of ${[...names].join(', ')}` : 'No longer there';
}

function Vehicle() {
  const { from, to, vehicle } = app.route;
  const off = !from && !to && 'Choose a place first';
  return (
    <Field caption="As" label="Who is on the way">
      <Choices
        label="Who is on the way"
        value={String(vehicle)}
        options={[['1', 'Aircraft', 'aircraft'], ['2', 'Ground vehicle', 'vehicle']]}
        onChange={(flag) => actions.setRoute({ vehicle: Number(flag) })}
      />
      <Cell icon="swap" name="Swap start and end" off={off} onClick={() => actions.setRoute({ from: to, to: from })} />
      <Cell icon="close" name="Clear" off={off} onClick={() => actions.setRoute({ from: null, to: null })} />
    </Field>
  );
}

function Result({ network }: { network: Network }) {
  const { from, to, result } = app.route;
  if (!from || !to) return null;
  if (!result) return <NoRoute reason={obstacleBetween(network, from, to)} />;
  if (result.legs.length === 0) return <p class="empty">Start and end are the same place</p>;
  return <Legs route={result} />;
}

function NoRoute({ reason }: { reason: ReturnType<typeof obstacleBetween> }) {
  const text = {
    gone: 'One of the two places is no longer there.',
    apart: 'The two places aren’t connected.',
    locked: `A usage flag on the way keeps ${app.route.vehicle === 1 ? 'aircraft' : 'vehicles'} out.`,
  }[reason];
  return (
    <p class="note warn">
      <Icon name="warning" />
      <span>No route. {text}</span>
      {reason === 'apart' && <Cell icon="checks" caption="Checks" name="Open the checks" onClick={() => app.setPanel('checks')} />}
    </p>
  );
}

const Legs = ({ route: { legs, metres: all } }: { route: Route }) => (
  <>
    <p class="result">
      <strong>{metres(all)}</strong>
      <span {...tip('Time at the maximum speeds')}>{clock(drivingTime(legs))} min</span>
    </p>
    <ol class="list legs">
      {stretchesOf(legs).map((stretch, i) => (
        <Stretch key={i} legs={stretch} />
      ))}
    </ol>
  </>
);

function Stretch({ legs }: { legs: readonly RouteLeg[] }) {
  const pieces = legs.map((leg) => leg.piece);
  const [first] = pieces;
  const show = () => {
    actions.showPieces(pieces.map((p) => p.id));
    app.setPanel('route');
  };
  return (
    <li>
      <button type="button" onClick={show} {...lights(() => pieces.map((p) => p.pts))}>
        <span>
          {legs.length > 1 ? taxiwayOf(first.name) : pieceTitle(first)}
          {legs.length > 1 && <small>× {legs.length}</small>}
        </span>
        <span>{metres(legs.reduce((sum, leg) => sum + leg.metres, 0))}</span>
        <span>{first.speed || '–'} kt</span>
      </button>
    </li>
  );
}
