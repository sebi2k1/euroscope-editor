import { metresPerDegree, type LatLon } from '../geo/coords.ts';
import { along } from '../geo/path.ts';
import type { OsmItem } from './items.ts';
import { assemble, type OsmFileData } from './objects.ts';
import { readJson } from './read-json.ts';
import { readXml } from './read-xml.ts';

const isXml = (text: string): boolean => /^\ufeff?\s*</.test(text);

/** Whether a text is a file with data of OpenStreetMap, by how it begins. */
export function isOsm(text: string): boolean {
  if (isXml(text)) return /<osm[\s>]/.test(text);
  return /^\ufeff?\s*\{/.test(text) && (/"osm3s"\s*:|"elements"\s*:/.test(text) || /"type"\s*:\s*"FeatureCollection"/.test(text));
}

/** Reads such a file, in any of the formats that OpenStreetMap, Overpass and JOSM have. Throws a message for people if there is no airport in it. */
export function parseOsm(text: string): OsmFileData {
  const { items, time, areas, remark } = isXml(text) ? readAssembled(text) : readJson(text);
  // Overpass answers with what it has so far when it runs out of time, and only says so in a remark.
  if (remark && /error/i.test(remark)) throw new Error('is incomplete, because the server gave up. Get it once more');
  const found = numbered(withoutTowns(items));
  if (found.length === 0) throw new Error('has no taxiways, stands or runways');
  return { items: found, time, areas };
}

function readAssembled(text: string): OsmFileData & { remark: string | undefined } {
  const { remark, ...objects } = readXml(text);
  return { ...assemble(objects), remark };
}

/** Gives every part of an object an id of its own. */
function numbered(items: readonly OsmItem[]): OsmItem[] {
  const count = new Map<string, number>();
  return items.map((item) => {
    const n = (count.get(item.id) ?? 0) + 1;
    count.set(item.id, n);
    return n === 1 ? item : { ...item, id: `${item.id}#${n}` };
  });
}

/** The size of the squares that the area is sorted into, in metres. */
const SQUARE = 250;

/** Without the buildings of the towns around, which a map export has as well: only those in squares next to an airfield. */
function withoutTowns(items: readonly OsmItem[]): OsmItem[] {
  const isAirfield = ({ kind, tags }: OsmItem) => kind !== 'building' || tags.has('aeroway');
  const airfield = items.filter(isAirfield);
  if (airfield.length === 0) return [];
  const scale = metresPerDegree(airfield[0].pts[0].lat);
  const squareAt = (p: LatLon, east = 0, north = 0) => `${Math.floor((p.lon * scale.lon) / SQUARE) + east} ${Math.floor((p.lat * scale.lat) / SQUARE) + north}`;
  const near = new Set<string>();
  for (const { pts } of airfield) {
    for (const { at } of [{ at: pts[0] }, ...along(pts, SQUARE)]) {
      for (const east of [-1, 0, 1]) for (const north of [-1, 0, 1]) near.add(squareAt(at, east, north));
    }
  }
  return items.filter((item) => isAirfield(item) || near.has(squareAt(item.pts[0])));
}
