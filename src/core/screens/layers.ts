import { isOnEarth, type LatLon } from '../geo/coords.ts';
import { byName } from '../lists.ts';
import type { Label } from '../sector/ese.ts';
import type { EseModel } from '../sector/ese-model.ts';
import { LINE_SECTIONS, type LineSection, type NamedPoint, type Region, type Runway, type Segment } from '../sector/sct.ts';
import type { SctModel } from '../sector/sct-model.ts';
import { itemKey, type AsrScreen } from './asr.ts';
import type { Shown } from './edit.ts';

/** What can be switched on and off in a screen, by the types that EuroScope has for it. */

export interface Layer {
  /** As a screen names it, for example `Regions:EDZZ Taxiways`. */
  key: string;
  name: string;
  count: number;
  /** Some of it is near the airport. */
  near: boolean;
}

export interface LayerType {
  type: string;
  title: string;
  items: Layer[];
  /** Free text is switched per group, but stored per text. */
  groups?: Map<string, Layer[]>;
}

/** The words of EuroScope's own dialog for what a screen shows. */
const LINE_TITLES: Record<LineSection, string> = {
  GEO: 'Geo lines',
  ARTCC: 'ARTCC boundaries',
  'ARTCC HIGH': 'ARTCC high',
  'ARTCC LOW': 'ARTCC low',
  SID: 'SIDs',
  STAR: 'STARs',
  'HIGH AIRWAY': 'High airways',
  'LOW AIRWAY': 'Low airways',
};
const LINES = Object.keys(LINE_SECTIONS) as LineSection[];

const POINTS = [
  ['AIRPORT', 'Airports'],
  ['FIXES', 'Fixes'],
  ['VOR', 'VORs'],
  ['NDB', 'NDBs'],
] as const;

const labelsOf = (ese: EseModel | undefined, sct: SctModel | undefined): Label[] => [...(ese?.labels ?? []), ...(sct?.labels ?? [])];
const nameOfText = ({ group, text }: Label): string => `${group}\\${text}`;

/** All that the open files have. `isNear` tells whether a place belongs to the airport. */
export function layersOf(ese: EseModel | undefined, sct: SctModel | undefined, isNear: (place: LatLon) => boolean): LayerType[] {
  const hasNear = (s: Segment) => isNear(s.a) || isNear(s.b);
  const lines = (section: LineSection) => sct?.segments(section) ?? [];
  const types = [
    layerType('Regions', 'Regions', sct?.regions ?? [], (r) => r.name, (r) => r.pts.some(isNear)),
    layerType(LINE_SECTIONS.GEO, LINE_TITLES.GEO, lines('GEO').filter((s) => isOnEarth(s.a)), (s) => s.group, hasNear),
    grouped(layerType('Free Text', 'Free text', labelsOf(ese, sct), nameOfText, isNear)),
    layerType('Runways', 'Runways', sct?.runways ?? [], (r) => r.label, (r) => r.ends.some(isNear)),
    ...LINES.filter((s) => s !== 'GEO').map((section) => layerType(LINE_SECTIONS[section], LINE_TITLES[section], lines(section), (s) => s.group, hasNear)),
    ...POINTS.map(([section, type]) => layerType(type, type, sct?.points(section) ?? [], (p) => p.name, isNear)),
  ];
  return types.filter((t) => t.items.length > 0);
}

function layerType<T>(type: string, title: string, objects: readonly T[], nameOf: (object: T) => string, isNear: (object: T) => boolean): LayerType {
  const items = [...Map.groupBy(objects, nameOf)].map(([name, all]) => ({ key: itemKey({ type, name }), name, count: all.length, near: all.some(isNear) }));
  return { type, title, items: items.sort((a, b) => byName(a.name, b.name)) };
}

const grouped = (texts: LayerType): LayerType => ({ ...texts, groups: Map.groupBy(texts.items, ({ name }) => name.slice(0, name.indexOf('\\'))) });

/** What of the open files is on the map. */
export interface Drawing {
  regions: Region[];
  segments: { section: LineSection; list: Segment[] }[];
  labels: Label[];
  runways: Runway[];
  points: (NamedPoint & { type: string })[];
}

/** Picks what is switched on. `visible` has the keys of layers. */
export function drawingOf(ese: EseModel | undefined, sct: SctModel | undefined, visible: ReadonlySet<string>): Drawing {
  const types = new Set([...visible].map((key) => key.slice(0, key.indexOf(':'))));
  // Some sections are long, so they aren't even read until something in them is on.
  const pick = <T>(type: string, read: () => readonly T[] | undefined, nameOf: (object: T) => string): T[] =>
    types.has(type) ? (read() ?? []).filter((object) => visible.has(itemKey({ type, name: nameOf(object) }))) : [];
  return {
    regions: pick('Regions', () => sct?.regions, (r) => r.name),
    segments: LINES.map((section) => ({ section, list: pick(LINE_SECTIONS[section], () => sct?.segments(section), (s) => s.group).filter((s) => isOnEarth(s.a) && isOnEarth(s.b)) })),
    labels: pick('Free Text', () => labelsOf(ese, sct), nameOfText),
    runways: pick('Runways', () => sct?.runways, (r) => r.label),
    points: POINTS.flatMap(([section, type]) => pick(type, () => sct?.points(section), (p) => p.name).map((p) => ({ ...p, type }))),
  };
}

/** What has to change in a screen so that it shows what is switched on. */
export function differenceTo(screen: AsrScreen, visible: ReadonlySet<string>): { add: Shown[]; remove: Shown[] } {
  const stored = new Set(screen.items.map(itemKey));
  return { add: [...visible].filter((key) => !stored.has(key)).map(typeAndName), remove: [...stored].filter((key) => !visible.has(key)).map(typeAndName) };
}

function typeAndName(key: string): Shown {
  const at = key.indexOf(':');
  return { type: key.slice(0, at), name: key.slice(at + 1) };
}
