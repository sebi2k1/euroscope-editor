import { useState } from 'preact/hooks';
import { inOrder } from '../../core/lists.ts';
import type { Airport } from '../../core/sector/airports.ts';
import type { Exit } from '../../core/sector/ese.ts';
import { pieceTitle } from '../../core/sector/names.ts';
import { alongRunway, runwayOf, sideAt } from '../../core/sector/runways.ts';
import * as actions from '../actions.ts';
import { app } from '../app.ts';
import { metres } from '../format.ts';
import { Icon } from '../icons.tsx';
import { Cell } from '../parts/buttons.tsx';
import { lights } from '../parts/lists.tsx';
import { tip } from '../parts/tip.tsx';

/** Runway exits in the order of the file, because EuroScope takes the first one it can use. */
export function ExitsPanel() {
  const { here } = app.airports;
  if (!app.files.ese || !here) return <p class="empty">Needs an .ese file</p>;
  const names = runwayNames(here);
  if (names.length === 0) return <p class="empty">No runway and no exits at {here.code}</p>;
  return (
    <>
      <Exits airport={here} names={names} />
      <div class="cells">
        <Cell icon="exit" caption="New exit" name="Draw a new exit" hotkey="E" onClick={() => app.setTool('exit')} />
      </div>
    </>
  );
}

/** Also those that only the exits name. */
function runwayNames({ code, runways, network }: Airport): string[] {
  const own = runways.filter((r) => r.airport === code).flatMap((r) => r.ends.map((end) => end.name));
  return inOrder([...own, ...network.exits.map((e) => e.runway)]);
}

function Exits({ airport, names }: { airport: Airport; names: readonly string[] }) {
  const [chosen, setChosen] = useState<string>();
  const byRunway = Map.groupBy(airport.network.exits, (e) => e.runway);
  const selected = app.selected.pieces.find((p) => p.kind === 'exit')?.runway;
  const runway = [chosen, selected, names.find((n) => byRunway.has(n))].find((n) => n !== undefined && names.includes(n)) ?? names[0];
  const exits = byRunway.get(runway) ?? [];
  return (
    <>
      <div class="choices runways" role="group" aria-label="Runway">
        {names.map((name) => (
          <button key={name} type="button" aria-pressed={name === runway} onClick={() => setChosen(name)}>
            {name} <span class="count">{byRunway.get(name)?.length ?? 0}</span>
          </button>
        ))}
      </div>
      <p class="hint">EuroScope takes the first usable one from the top.</p>
      <div class="columns exits" aria-hidden="true">
        <span>Exit</span>
        <span>Side</span>
        <span>kt</span>
        <span {...tip('Distance from the threshold')}>From thr</span>
        <span>Order</span>
      </div>
      <ol class="exits">
        {exits.map((exit, i) => (
          <ExitRow key={exit.id} airport={airport} exit={exit} before={exits[i - 1]} after={exits[i + 1]} />
        ))}
      </ol>
      {exits.length === 0 && <p class="empty">No exits for {runway}</p>}
    </>
  );
}

function ExitRow({ airport, exit, before, after }: { airport: Airport; exit: Exit; before?: Exit; after?: Exit }) {
  const landing = runwayOf(exit, airport.runways);
  const isSelected = app.selected.pieces.some((p) => p.id === exit.id);
  const title = pieceTitle(exit);
  const show = () => {
    actions.showPieces([exit.id]);
    app.setPanel('exits');
  };
  return (
    <li class={isSelected ? 'on' : undefined}>
      <button type="button" class="exit" onClick={show} {...lights(() => [exit.pts])}>
        <strong>{exit.name || '–'}</strong>
        <Side exit={exit} airport={airport} />
        <span>{exit.speed || '–'}</span>
        <span>{landing ? metres(alongRunway(landing.from, landing.to, exit.pts[0]).along) : '–'}</span>
      </button>
      <button type="button" aria-label={`Move ${title} up`} disabled={!before} onClick={() => before && actions.swapExits(before, exit)}>
        <Icon name="up" />
      </button>
      <button type="button" aria-label={`Move ${title} down`} disabled={!after} onClick={() => after && actions.swapExits(exit, after)}>
        <Icon name="down" />
      </button>
    </li>
  );
}

function Side({ exit, airport }: { exit: Exit; airport: Airport }) {
  const side = sideAt(exit, airport.runways);
  if (side === null || side === exit.side.toUpperCase()) return <span>{exit.side || '–'}</span>;
  return (
    <span class="bad" {...tip('Wrong side', `It leaves to the ${side.toLowerCase()}`)}>
      {exit.side || '–'}
      <Icon name="error" />
    </span>
  );
}
