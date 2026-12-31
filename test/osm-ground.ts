import { metresPerDegree, type LatLon } from '../src/core/geo/coords.ts';
import { compareWithOsm } from '../src/core/osm/compare.ts';
import type { Difference } from '../src/core/osm/difference.ts';
import type { OsmItem } from '../src/core/osm/items.ts';
import { parseOsm } from '../src/core/osm/read.ts';
import { Takeover } from '../src/core/osm/takeover/takeover.ts';
import { airportsOf } from '../src/core/sector/airports.ts';
import { buildNetwork } from '../src/core/sector/network.ts';
import type { Runway } from '../src/core/sector/sct.ts';
import { example, openEse, openSct } from './helpers.ts';

/** Small ground networks and what OpenStreetMap has of them, for the tests that compare the two. */

const EAST = metresPerDegree(48);
/** A place by its metres to the east and north. */
export const p = (x: number, y: number): LatLon => ({ lat: 48 + y / EAST.lat, lon: 11 + x / EAST.lon });
export type Points = [number, number][];
const coords = (pts: Points) => pts.map(([x, y]) => `COORD:${p(x, y).lat.toFixed(7)}:${p(x, y).lon.toFixed(7)}\n`).join('');
/** A ground network from lines such as `A/1:15:1:G5`. */
const ground = (pieces: [string, Points][]) => `[GROUND]\n${pieces.map(([head, pts]) => `TAXI:${head}\n${coords(pts)}`).join('')}`;
export const item = (kind: OsmItem['kind'], ref: string, pts: Points, tags: Record<string, string> = {}): OsmItem => ({ id: `${kind} ${ref} ${pts}`, kind, ref, pts: pts.map(([x, y]) => p(x, y)), closed: false, tags: new Map(Object.entries(tags)) });
export const beforeRunway = { 'holding_position:type': 'runway' };
export const runway = (from: [number, number], to: [number, number]) => ({ ends: [p(...from), p(...to)] }) as unknown as Runway;

export const summary = (d: Difference) => [d.kind, d.what, d.name || '–', d.metres && Math.round(d.metres), d.names && [...d.names.values()].join()].filter(Boolean).join(' ');

export function openGround(pieces: [string, Points][] | string, runways: Runway[] = []) {
  const file = openEse(typeof pieces === 'string' ? pieces : ground(pieces));
  const net = () => buildNetwork(file.model.pieces);
  const compare = (items: OsmItem[]) => compareWithOsm(net(), runways, items, p(0, 0));
  /** Takes objects over and tells which ones there was nothing to add of. */
  const take = (items: OsmItem[], wanted = items) =>
    file.history.run('take', (tx) => {
      const all = new Takeover(net(), runways, items, p(0, 0));
      const left = all.add(wanted).map((i) => i.ref);
      all.write(tx, file.doc, () => file.model.pieces);
      return left;
    });
  const heads = () => net().taxis.map((t) => [t.name, t.speed, t.flag ?? '', t.end].join(':'));
  return { ...file, net, compare, take, heads };
}

export const EDZZ = (() => {
  const sct = openSct(example('EDZZ.sct')).model;
  return { runways: sct.runways, points: sct.points('AIRPORT'), items: parseOsm(new TextDecoder().decode(example('EDZZ.osm'))).items };
})();
export const edzz = () => {
  const file = openEse(example('EDZZ.ese'));
  const airport = () => airportsOf(file.model.pieces, EDZZ.points, EDZZ.runways)[0];
  const compare = () => compareWithOsm(airport().network, EDZZ.runways, EDZZ.items, airport());
  return { ...file, airport, compare };
};
