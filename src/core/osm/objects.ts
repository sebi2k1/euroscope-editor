import type { Area } from '../geo/area.ts';
import { isSamePlace, type LatLon } from '../geo/coords.ts';
import { isAreaWay, itemOf, type OsmItem } from './items.ts';

/** What a file has, turned into the things of an airport. */
export interface OsmFileData {
  items: OsmItem[];
  /**
   * When the data was taken from OpenStreetMap. An export of the site only says when each object was changed, but if
   * nothing was since the last one, it is as good as from then.
   */
  time: string | null;
  /** The areas that it has all of. Only .osm files say. */
  areas: Area[];
}

/** What a file has, as OpenStreetMap stores it. */
export interface OsmObjects {
  objects: OsmObject[];
  time: string | undefined;
  areas: Area[];
}

export interface OsmObject {
  type: 'node' | 'way' | 'relation';
  id: string;
  tags: Map<string, string>;
  changed: string | undefined;
  /** Where a node is, or the middle of a way if the file has nothing else of it. */
  at: LatLon | undefined;
  /** The nodes of a way. Some files give their places with the way itself. */
  nodes: { id: string; at?: LatLon }[];
  /** The parts of a relation. */
  members: Member[];
}

export interface Member {
  type: string;
  id: string;
  role: string;
  /** The course of a way, if the file gives it with the relation. */
  pts: LatLon[];
}

type Known = ReadonlyMap<string, OsmObject>;

export function assemble({ objects, time, areas }: OsmObjects): OsmFileData {
  const known = byId(objects);
  const all = [...known.values()];
  const items = [
    ...all.filter((o) => o.type === 'node').flatMap(itemsOfNode),
    ...all.filter((o) => o.type === 'way').flatMap((way) => itemsOfWay(way, known)),
    ...all.filter((o) => o.type === 'relation').flatMap((relation) => itemsOfRelation(relation, known)),
  ];
  return { items, time: timeOf(time) ?? timeOf(latestOf(objects)), areas };
}

/** The same object can come twice, once with its tags and once only for its place. */
function byId(objects: readonly OsmObject[]): Known {
  const known = new Map<string, OsmObject>();
  for (const object of objects) {
    const key = `${object.type}/${object.id}`;
    const before = known.get(key);
    known.set(key, before ? { ...object, tags: new Map([...before.tags, ...object.tags]) } : object);
  }
  return known;
}

/** A moment in a form that can be compared, or null if it is none. */
export function timeOf(value: unknown): string | null {
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

const latestOf = (objects: readonly OsmObject[]): string => objects.reduce((latest, { changed = '' }) => (changed > latest ? changed : latest), '');

const listOf = (item: OsmItem | null): OsmItem[] => (item ? [item] : []);

function itemsOfNode({ id, tags, at }: OsmObject): OsmItem[] {
  return at && tags.size > 0 ? listOf(itemOf(`node/${id}`, tags, [at], false)) : [];
}

function itemsOfWay(way: OsmObject, known: Known): OsmItem[] {
  if (way.tags.size === 0) return [];
  const pts = pointsOf(way, known);
  return listOf(itemOf(`way/${way.id}`, way.tags, pts, isRing(pts) && isAreaWay(way.tags)));
}

function itemsOfRelation({ id, tags, members }: OsmObject, known: Known): OsmItem[] {
  if (tags.get('type') !== 'multipolygon') return [];
  const outline = members.filter((m) => m.type === 'way' && m.role !== 'inner').map((m) => courseOf(m, known));
  return ringsOf(outline).flatMap((ring) => listOf(itemOf(`relation/${id}`, tags, ring, true)));
}

function courseOf({ id, pts }: Member, known: Known): LatLon[] {
  const way = known.get(`way/${id}`);
  return pts.length === 0 && way ? pointsOf(way, known) : pts;
}

function pointsOf({ nodes, at }: OsmObject, known: Known): LatLon[] {
  const pts = nodes.map((node) => node.at ?? known.get(`node/${node.id}`)?.at).filter((p) => p !== undefined);
  return pts.length === 0 && at ? [at] : pts;
}

const isRing = (pts: readonly LatLon[]): boolean => pts.length > 3 && isSamePlace(pts[0], pts[pts.length - 1]);

/** Puts the pieces of outlines together. What doesn't close, for example at the edge of the file, is left out. */
function ringsOf(parts: readonly LatLon[][]): LatLon[][] {
  const open = parts.filter((pts) => pts.length > 1);
  const rings: LatLon[][] = [];
  for (let first = open.pop(); first; first = open.pop()) {
    const ring = joined(first, open);
    if (isRing(ring)) rings.push(ring);
  }
  return rings;
}

/** Goes on with the pieces that begin or end where it ends, until it is closed or there is none. Takes them out of the list. */
function joined(first: LatLon[], open: LatLon[][]): LatLon[] {
  let line = first;
  while (!isSamePlace(line[0], line[line.length - 1])) {
    const end = line[line.length - 1];
    const next = open.findIndex((pts) => isSamePlace(pts[0], end) || isSamePlace(pts[pts.length - 1], end));
    if (next < 0) break;
    const [pts] = open.splice(next, 1);
    line = [...line, ...(isSamePlace(pts[0], end) ? pts : pts.toReversed()).slice(1)];
  }
  return line;
}
