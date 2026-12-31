import { useState } from 'preact/hooks';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { Cell } from '../../parts/buttons.tsx';
import { Search } from '../../parts/lists.tsx';
import { Window } from '../../parts/windows.tsx';
import { Look } from './Look.tsx';
import { OpenStreetMap } from './OpenStreetMap.tsx';
import { GroundRadar, TopSky } from './plugins.tsx';
import { ScreenCard } from './ScreenCard.tsx';
import { TypeRow } from './TypeRow.tsx';

/** What the map shows, and what else it could. */
export function LayersPanel() {
  const [text, setText] = useState('');
  const query = text.trim().toLowerCase();
  const { all } = app.layers;
  return (
    <Window side="left" label="Layers" title="Layers" tools={<Tools />}>
      <div class="body">
        {app.screens.current && <ScreenCard file={app.screens.current} />}
        {all.length > 0 && <Search label="Find a layer" value={text} onInput={setText} />}
        {all.map((type) => (
          <TypeRow key={type.type} type={type} query={query} />
        ))}
        <GroundRadar query={query} />
        <TopSky query={query} />
        {query === '' && <OpenStreetMap />}
        <Look />
      </div>
    </Window>
  );
}

function Tools() {
  const { network, names, everywhere } = app.layers;
  return (
    <>
      <Cell icon="network" name="Ground network" on={network} off={!app.files.ese && 'Needs an .ese file'} onClick={() => actions.flip('network')} />
      <Cell icon="names" name="Names on the map" on={names} onClick={() => actions.flip('names')} />
      <Cell icon="near" name={`List only what is near ${app.airports.code ?? 'the airport'}`} on={!everywhere} onClick={() => actions.flip('everywhere')} />
    </>
  );
}
