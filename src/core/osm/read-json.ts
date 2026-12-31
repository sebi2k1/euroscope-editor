import { placeKey, type LatLon } from '../geo/coords.ts';
import { itemOf, type OsmItem } from './items.ts';
import { assemble, timeOf, type OsmFileData, type OsmObject } from './objects.ts';

/** Reads the JSON of Overpass, or GeoJSON as overpass turbo and JOSM export it. */
export function readJson(text: string): OsmFileData & { remark: string | undefined } {
  const root = parsed(text);
  if (Array.isArray(root?.elements)) return { ...assemble(objectsIn(root as OverpassJson)), remark: root.remark };
  if (Array.isArray(root?.features)) return { ...readGeoJson(root as GeoJson), remark: undefined };
  throw new Error('has no OpenStreetMap data');
}

function parsed(text: string): { elements?: unknown; features?: unknown; remark?: string } | null {
  try {
    return JSON.parse(text.replace(/^\ufeff/, ''));
  } catch {
    throw new Error('is incomplete');
  }
}

interface OverpassJson {
  osm3s?: { timestamp_osm_base?: string };
  elements: Element[];
}

interface Element {
  type: OsmObject['type'];
  id: number;
  lat?: number;
  lon?: number;
  timestamp?: string;
  tags?: Record<string, string>;
  nodes?: number[];
  geometry?: (LatLon | null)[];
  center?: LatLon;
  members?: { type: string; ref: number; role: string; geometry?: (LatLon | null)[] }[];
}

const objectsIn = ({ osm3s, elements }: OverpassJson) => ({ objects: elements.map(objectOf), time: osm3s?.timestamp_osm_base, areas: [] });

const objectOf = ({ type, id, lat, lon, timestamp, tags, nodes, geometry, center, members = [] }: Element): OsmObject => ({
  type,
  id: String(id),
  tags: tagsOf(tags),
  changed: timestamp,
  at: lat !== undefined && lon !== undefined ? { lat, lon } : center,
  nodes: (nodes ?? geometry ?? []).map((node, i) => ({ id: String(node), at: geometry?.[i] ?? undefined })),
  members: members.map((m) => ({ type: m.type, id: String(m.ref), role: m.role, pts: (m.geometry ?? []).filter((p) => p !== null) })),
});

const tagsOf = (values: Record<string, unknown> | null | undefined): Map<string, string> =>
  new Map(Object.entries(values ?? {}).filter(([, value]) => value !== null && typeof value !== 'object').map(([key, value]) => [key, String(value)]));

type Position = [lon: number, lat: number];

interface GeoJson {
  timestamp?: string;
  features: Feature[];
}

interface Feature {
  id?: string | number;
  properties?: Record<string, unknown> | null;
  geometry?: Geometry | null;
}

type Geometry =
  | { type: 'Point'; coordinates: Position }
  | { type: 'LineString'; coordinates: Position[] }
  | { type: 'MultiLineString' | 'Polygon'; coordinates: Position[][] }
  | { type: 'MultiPolygon'; coordinates: Position[][][] };

const readGeoJson = ({ timestamp, features }: GeoJson): OsmFileData => ({ items: features.flatMap(itemsOfFeature), time: timeOf(timestamp), areas: [] });

function itemsOfFeature({ id, properties, geometry }: Feature): OsmItem[] {
  if (!geometry) return [];
  const nested = properties?.tags;
  const tags = tagsOf(nested && typeof nested === 'object' ? (nested as Record<string, unknown>) : properties);
  const own = tags.get('@id') ?? String(id ?? '');
  tags.delete('@id');
  const isArea = geometry.type === 'Polygon' || geometry.type === 'MultiPolygon';
  const items = linesOf(geometry).map((line) => itemOf(own, tags, line.map(([lon, lat]) => ({ lat, lon })), isArea)).filter((item) => item !== null);
  return /^(node|way|relation)\/-?\d+$/.test(own) ? items : items.map((item) => ({ ...item, id: placeId(item) }));
}

/** The lines or outlines of a geometry. Holes can't be taken over. */
function linesOf({ type, coordinates }: Geometry): Position[][] {
  switch (type) {
    case 'Point':
      return [[coordinates]];
    case 'LineString':
      return [coordinates];
    case 'MultiLineString':
      return coordinates;
    case 'Polygon':
      return [coordinates[0]];
    case 'MultiPolygon':
      return coordinates.map((polygon) => polygon[0]);
    default:
      return [];
  }
}

/** What has no number goes by its place, so that it is the same in every file. */
const placeId = ({ kind, pts }: OsmItem): string => [kind, placeKey(pts[0]), placeKey(pts[pts.length - 1]), pts.length].join('/');
