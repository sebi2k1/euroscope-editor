import { isOnEarth, isSamePlace, type LatLon } from '../geo/coords.ts';

/** What OpenStreetMap has of airports. The app never writes this data back. */

export type OsmKind = 'taxiway' | 'stand' | 'holding' | 'runway' | 'paved' | 'building';

export type Tags = ReadonlyMap<string, string>;

export interface OsmItem {
  /** Kind and number over there, for example `way/123456`, or the place. Further parts of one object end in `#2` and so on. */
  id: string;
  kind: OsmKind;
  ref: string;
  pts: LatLon[];
  /** An area. Its first point isn't repeated at the end. */
  closed: boolean;
  tags: Tags;
}

/** Some objects have several names, such as 105;106. */
export const namesOf = (ref: string): string[] =>
  ref
    .split(/[:;,]/)
    .map((name) => name.trim())
    .filter((name) => name !== '');

const KINDS = new Map<string, OsmKind>([
  ['taxiway', 'taxiway'],
  ['taxilane', 'taxiway'],
  ['runway', 'runway'],
  ['parking_position', 'stand'],
  ['holding_position', 'holding'],
  ['apron', 'paved'],
  ['helipad', 'paved'],
  ['terminal', 'building'],
  ['hangar', 'building'],
]);

const isSet = (tags: Tags, key: string): boolean => (tags.get(key) ?? 'no') !== 'no';

function kindOf(tags: Tags, isArea: boolean): OsmKind | null {
  const isOutOfUse = isSet(tags, 'disused') || isSet(tags, 'abandoned');
  if (isOutOfUse) return null;
  const kind = KINDS.get(tags.get('aeroway') ?? '');
  if (kind) return isArea && (kind === 'taxiway' || kind === 'runway') ? 'paved' : kind;
  if (tags.has('area:aeroway')) return 'paved';
  return isSet(tags, 'building') ? 'building' : null;
}

/** Closed ways are areas, but for lines that lead around in a circle, which taxiways and runways can do. */
export const isAreaWay = (tags: Tags): boolean => tags.get('area') === 'yes' || !/^(taxiway|taxilane|runway|holding_position)$/.test(tags.get('aeroway') ?? '');

function refOf(tags: Tags): string {
  const written = tags.get('ref') ?? tags.get('name') ?? '';
  const ref = written.replace(/^(taxiway|taxilane|twy|rollweg|stand|gate|position)\s+(?=\S)/i, '').trim();
  return namesOf(ref).length === 0 ? '' : ref;
}

/** What an object of these tags and points is, or null if it has nothing to do with an airport. */
export function itemOf(id: string, tags: Tags, line: readonly LatLon[], isArea: boolean): OsmItem | null {
  const kind = kindOf(tags, isArea);
  if (!kind) return null;
  const pts = line.filter((p, i) => isOnEarth(p) && (i === 0 || !isSamePlace(p, line[i - 1])));
  if (isArea && pts.length > 1 && isSamePlace(pts[0], pts[pts.length - 1])) pts.pop();
  return pts.length >= leastPoints(kind, isArea) ? { id, kind, ref: refOf(tags), pts, closed: isArea, tags } : null;
}

function leastPoints(kind: OsmKind, isArea: boolean): number {
  if (isArea) return 3;
  return kind === 'stand' || kind === 'holding' ? 1 : 2;
}
