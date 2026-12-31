import type { Difference } from '../core/osm/difference.ts';
import type { OsmItem, OsmKind } from '../core/osm/items.ts';
import type { IconName } from './icons.tsx';

/** What objects of OpenStreetMap are called and look like. */
export const OSM_KINDS: Record<OsmKind, { one: string; many: string; icon: IconName }> = {
  taxiway: { one: 'Taxiway', many: 'Taxiways', icon: 'taxi' },
  stand: { one: 'Stand', many: 'Stands', icon: 'aircraft' },
  holding: { one: 'Holding point', many: 'Holding points', icon: 'holding' },
  runway: { one: 'Runway', many: 'Runways', icon: 'runway' },
  paved: { one: 'Apron', many: 'Aprons', icon: 'region' },
  building: { one: 'Building', many: 'Buildings', icon: 'building' },
};

export const osmTitle = ({ kind, ref }: OsmItem): string => `${OSM_KINDS[kind].one}${ref && ` ${ref}`}`;

/** Signs of the differences, in the list and on the map. */
export const SIGNS = { missing: 'add', moved: 'move', renamed: 'unequal', extra: 'minus' } as const satisfies Record<Difference['kind'], IconName>;
