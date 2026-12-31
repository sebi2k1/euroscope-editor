import { areaAround, isIn } from '../geo/area.ts';
import type { LatLon } from '../geo/coords.ts';
import type { Network } from '../sector/network.ts';
import type { Runway } from '../sector/sct.ts';
import { compareEnds } from './compare-ends.ts';
import { compareLines, compareNames } from './compare-taxiways.ts';
import { inListOrder, type Comparison, type Difference } from './difference.ts';
import type { OsmItem } from './items.ts';
import { StandNames } from './stand-names.ts';

/** What OpenStreetMap and the ground network of an airport have differently. */
export function compareWithOsm(net: Network, runways: readonly Runway[], items: readonly OsmItem[], at: LatLon): Difference[] {
  const of: Comparison['of'] = (...kinds) => items.filter((item) => kinds.includes(item.kind));
  const lines = of('taxiway', 'stand', 'runway');
  if (lines.length === 0) return [];
  const comparison: Comparison = { net, runways, at, stands: new StandNames(net, items), of };
  // What lies outside of the data, or at its very edge, isn't missing there.
  const data = areaAround(lines.flatMap((item) => item.pts), -1);
  const isCovered = ({ kind, paths }: Difference) => kind !== 'extra' || paths.flat().some((p) => isIn(data, p));
  return [...compareLines(comparison), ...compareNames(comparison), ...compareEnds(comparison)].filter(isCovered).sort(inListOrder);
}
