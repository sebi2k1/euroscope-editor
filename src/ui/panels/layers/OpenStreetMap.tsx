import { useState } from 'preact/hooks';
import type { OsmKind } from '../../../core/osm/items.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { Icon } from '../../icons.tsx';
import { OSM_KINDS } from '../../osm-kinds.ts';
import { Branch, Check } from '../../parts/lists.tsx';
import { tip } from '../../parts/tip.tsx';
import { GetOsm } from '../osm/GetOsm.tsx';

/** A layer to compare the others with. */
export function OpenStreetMap() {
  if (!app.airports.here) return null;
  return (
    <section class="radar osm">
      <h3 {...tip('OpenStreetMap', 'View only. Select something in it to add it to your files.')}>
        <Icon name="osm" /> OpenStreetMap <Icon name="lock" />
      </h3>
      {app.osm.data.items.length === 0 ? <GetOsm /> : <Kinds />}
    </section>
  );
}

function Kinds() {
  const [isOpen, setOpen] = useState(false);
  const { items } = app.osm.data;
  const counts = Map.groupBy(items, (item) => item.kind);
  const kinds = (Object.keys(OSM_KINDS) as OsmKind[]).filter((kind) => counts.has(kind));
  return (
    <Branch label="OpenStreetMap" open={isOpen} onToggle={() => setOpen(!isOpen)} head={<Show />}>
      {kinds.map((kind) => (
        <li key={kind}>
          <Check label={OSM_KINDS[kind].many} icon={OSM_KINDS[kind].icon} on={Number(app.osm.isShown(kind))} count={counts.get(kind)!.length} onChange={(isOn) => actions.showOsmKind(kind, isOn)} />
        </li>
      ))}
      <li class="newer">
        <GetOsm />
      </li>
    </Branch>
  );
}

const Show = () => (
  <label {...tip('OpenStreetMap on the map', undefined, 'O')}>
    <input type="checkbox" aria-label="OpenStreetMap on the map" checked={app.osm.on} onChange={actions.toggleOsm} />
    <span class="name">Show</span>
    <span class="count">{app.osm.data.date}</span>
  </label>
);
