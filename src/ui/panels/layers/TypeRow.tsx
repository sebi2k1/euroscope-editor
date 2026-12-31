import { useState } from 'preact/hooks';
import type { Layer, LayerType } from '../../../core/screens/layers.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import type { IconName } from '../../icons.tsx';
import { Branch, Check, FirstOf } from '../../parts/lists.tsx';

const MOST_ROWS = 250;
const ICONS: Record<string, IconName> = {
  Regions: 'region',
  Geo: 'line',
  'Free Text': 'text',
  Runways: 'runway',
  Sids: 'departure',
  Stars: 'arrival',
  'ARTCC boundary': 'boundary',
  'ARTCC high boundary': 'boundary',
  'ARTCC low boundary': 'boundary',
  'High airways': 'airway',
  'Low airways': 'airway',
  Airports: 'near',
  Fixes: 'fixpoint',
  VORs: 'vor',
  NDBs: 'ndb',
};

/** A layer, or the ones of a group that are switched together. */
interface Row {
  name: string;
  layers: readonly Layer[];
}

/** The layers of one type, such as all regions. */
export function TypeRow({ type, query }: { type: LayerType; query: string }) {
  const [isOpen, setOpen] = useState(false);
  const rows = rowsOf(type, query);
  if (rows.length === 0) return null;
  return (
    <Branch
      label={type.title}
      open={isOpen || query !== ''}
      onToggle={() => setOpen(!isOpen)}
      head={<Switch name={type.title} layers={rows.flatMap((r) => r.layers)} icon={ICONS[type.type]} count={rows.length} />}
    >
      <FirstOf
        items={rows}
        most={MOST_ROWS}
        hint=", use the search"
        row={({ name, layers }) => (
          <li key={name}>
            <Switch name={name || '(no name)'} layers={layers} />
          </li>
        )}
      />
    </Branch>
  );
}

/** Those that are near the airport or on the map, and have the text in their names. */
function rowsOf({ items, groups }: LayerType, query: string): Row[] {
  const isWanted = (layer: Layer) => app.layers.isListed(layer) && layer.name.toLowerCase().includes(query);
  const all = groups ? [...groups] : items.map((layer) => [layer.name, [layer]] as const);
  return all.map(([name, layers]) => ({ name, layers: layers.filter(isWanted) })).filter(({ layers }) => layers.length > 0);
}

function Switch({ name, layers, icon, count }: Row & { icon?: IconName; count?: number }) {
  const on = layers.filter((layer) => app.layers.visible.has(layer.key)).length;
  return <Check label={name} on={on} of={layers.length} icon={icon} count={count} onChange={(isOn) => actions.switchLayers(layers, isOn)} />;
}
