import type { LatLon } from '../geo/coords.ts';
import { headingAt, Lines } from '../geo/lines.ts';
import { along, partOf, pathLength } from '../geo/path.ts';
import { isForVehicles, type Taxi } from '../sector/ese.ts';
import { taxiwayOf } from '../sector/names.ts';
import { sum, together, type Comparison, type Difference } from './difference.ts';
import type { OsmItem } from './items.ts';
import { isSameTaxiway, plain } from './names.ts';
import { angleBetweenLines, LEAST_STRETCH, missingStretches, taxiableLines } from './nearness.ts';

/** Stretches of taxiways that only one of the two has. */
export function compareLines({ net, runways, at, stands, of }: Comparison): Difference[] {
  const taxiways = of('taxiway');
  if (taxiways.length === 0) return [];
  const network = taxiableLines(net, runways, at);
  const osm = new Lines(at, of('taxiway', 'stand', 'runway'));
  // The way to a stand is told with the stand. OpenStreetMap has the roads for vehicles among all other roads.
  const pieces = net.taxis.filter((piece) => !isForVehicles(piece) && !stands.has(piece));
  const missing = taxiways.map((item) => ({ ...onlyThere(item.pts, network), kind: 'missing' as const, name: item.ref, items: [item] }));
  const extra = pieces.map((piece) => ({ ...onlyThere(piece.pts, osm), kind: 'extra' as const, name: taxiwayOf(piece.name), pieces: [piece] }));
  return [...ofOneTaxiway(missing), ...ofOneTaxiway(extra).filter((d) => d.metres! >= LEAST_STRETCH)];
}

function onlyThere(pts: readonly LatLon[], others: ReturnType<typeof taxiableLines>) {
  const paths = missingStretches(pts, others).map(([from, to]) => partOf(pts, from, to));
  return { what: 'taxiway' as const, metres: sum(paths.map(pathLength)), paths, items: [], pieces: [] };
}

function ofOneTaxiway(found: readonly Difference[]): Difference[] {
  const keyOf = ({ name, items, pieces }: Difference) => plain(name) || `${items[0]?.id ?? pieces[0].id}`;
  return together(found.filter((d) => d.paths.length > 0), keyOf, (same) => ({ name: same[0].name, metres: lengthOf(same) }));
}

const lengthOf = (all: readonly { metres?: number }[]): number => sum(all.map(({ metres = 0 }) => metres));

/** Shorter stretches with another name aren't worth telling. */
const LEAST_NAMED = 60;
/** How close a line has to run beside a piece to give it its name, and the greatest angle between them. */
const NAMES_WITHIN = 5;
const SAME_DIRECTION = 20;
/** The part of a piece that a line has to run beside. */
const MOST = 0.6;

/** Taxiways that OpenStreetMap has under another name. */
export function compareNames({ net, at, of }: Comparison): Difference[] {
  const named = new Lines(at, of('taxiway').filter((item) => item.ref !== ''));
  const renamed = net.taxis
    .filter((piece) => !isForVehicles(piece))
    .map((piece) => ({ piece, own: taxiwayOf(piece.name), refs: namesBeside(piece, named), metres: pathLength(piece.pts) }))
    .filter(({ own, refs }) => refs.length > 0 && !refs.some((ref) => isSameTaxiway(own, ref)));
  const pairs = [...Map.groupBy(renamed, ({ own, refs }) => `${plain(own)} ${plain(refs[0])}`).values()];
  const worthTelling = pairs.filter((pair) => lengthOf(pair) >= LEAST_NAMED).flat();
  return [...Map.groupBy(worthTelling, ({ own }) => own)].map(([name, all]) => ({
    kind: 'renamed',
    what: 'taxiway',
    name,
    names: new Map(all.map(({ piece, refs }) => [piece, refs[0]])),
    metres: lengthOf(all),
    paths: all.map(({ piece }) => piece.pts),
    items: [],
    pieces: all.map(({ piece }) => piece),
  }));
}

/** The names of the lines that most of a piece runs beside. */
function namesBeside({ pts }: Taxi, named: Lines<OsmItem>): string[] {
  const places = [...along(pts)];
  const refs = places.flatMap(({ at, way }) => {
    const beside = named.near(at, NAMES_WITHIN).filter((near) => angleBetweenLines(way, headingAt(near)) < SAME_DIRECTION);
    return [...new Set(beside.map((near) => near.line.ref))];
  });
  return [...Map.groupBy(refs, (ref) => ref)].filter(([, seen]) => seen.length > places.length * MOST).map(([ref]) => ref);
}
