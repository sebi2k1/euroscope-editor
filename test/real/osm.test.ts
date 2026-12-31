import assert from 'node:assert/strict';
import { test } from 'node:test';
import { History } from '../../src/core/files/history.ts';
import { LineDoc } from '../../src/core/files/linedoc.ts';
import { isIn } from '../../src/core/geo/area.ts';
import { distance, type LatLon } from '../../src/core/geo/coords.ts';
import { pathLength } from '../../src/core/geo/path.ts';
import { compareWithOsm } from '../../src/core/osm/compare.ts';
import type { Difference } from '../../src/core/osm/difference.ts';
import type { OsmItem } from '../../src/core/osm/items.ts';
import { parseOsm } from '../../src/core/osm/read.ts';
import { areaOf } from '../../src/core/osm/request.ts';
import { Takeover } from '../../src/core/osm/takeover/takeover.ts';
import { airportsOf } from '../../src/core/sector/airports.ts';
import { EseModel } from '../../src/core/sector/ese-model.ts';
import { buildNetwork, type Network } from '../../src/core/sector/network.ts';
import type { Runway } from '../../src/core/sector/sct.ts';
import { SctModel } from '../../src/core/sector/sct-model.ts';
import { open } from '../helpers.ts';
import { files, maps, nameOf, read } from './data.ts';

/** Airports out of OpenStreetMap, read and taken over into networks. */

const missing = maps.length === 0 && 'no files from OpenStreetMap here, run `npm run testdata` first';
const texts = new Map(maps.map((path) => [path, new TextDecoder().decode(read(path))]));
const itemsOf = new Map([...texts].map(([path, text]) => [path, parseOsm(text).items]));

const counted = (kinds: Iterable<string>) => {
  const n = Map.groupBy(kinds, (k) => k);
  return ['taxiway', 'stand', 'holding'].map((k) => `${n.get(k)?.length ?? 0} ${k}`).join(', ');
};

/** What the objects of a file are, told in another way than the app does it. */
function kindsIn(text: string): string[] {
  type Tags = Record<string, string>;
  const all: [id: string, tags: Tags, isArea: boolean][] = [];
  if (text.trimStart().startsWith('<')) {
    for (const [, type, id, , inside] of text.matchAll(/<(node|way) id="(-?\d+)"((?:[^>]*[^/])?)>([\s\S]*?)<\/\1>/g)) {
      all.push([`${type}/${id}`, Object.fromEntries([...inside.matchAll(/<tag k="([^"]*)" v="([^"]*)"\/>/g)].map(([, k, v]) => [k, v])), false]);
    }
  } else {
    const { elements = [], features = [] } = JSON.parse(text);
    for (const e of elements) if (e.type !== 'relation') all.push([`${e.type}/${e.id}`, e.tags ?? {}, false]);
    for (const f of features) all.push([f.id ?? f.properties['@id'], f.properties, /Polygon/.test(f.geometry.type)]);
  }
  const kinds: Record<string, string> = { taxiway: 'taxiway', taxilane: 'taxiway', parking_position: 'stand', holding_position: 'holding' };
  const found = new Map<string, string>();
  for (const [id, tags, isArea] of all) {
    const kind = kinds[tags.aeroway];
    const isInUse = tags.disused !== 'yes' && tags.abandoned !== 'yes';
    if (kind && isInUse && !(kind === 'taxiway' && (isArea || tags.area === 'yes'))) found.set(id, kind);
  }
  return [...found.values()];
}

for (const [path, items] of itemsOf) {
  test(`${nameOf(path)}: every taxiway, stand and holding point is read`, (t) => {
    const own = items.filter((i) => !i.id.startsWith('relation/') && !i.closed);
    const areas = items.filter((i) => !i.id.startsWith('relation/') && i.closed && (i.kind === 'stand' || i.kind === 'holding'));
    assert.equal(counted([...own, ...areas].map((i) => i.kind)), counted(kindsIn(texts.get(path)!)));
    assert.equal(new Set(items.map((i) => i.id)).size, items.length, 'every object has a name of its own');
    t.diagnostic(counted(items.map((i) => i.kind)));
  });
}

/** Adds everything that is missing in one step. Returns how to take it back. */
function takeAll(doc: LineDoc, model: EseModel, runways: readonly Runway[], items: readonly OsmItem[], at: LatLon) {
  const history = new History();
  const near = () => buildNetwork(model.pieces.filter((p) => p.pts[0] && distance(p.pts[0], at) < 9000));
  const before = near();
  const wanted = compareWithOsm(before, runways, items, at).filter((d) => d.kind === 'missing');
  history.run('Add all', (tx) => {
    const take = new Takeover(before, runways, items, at);
    take.add(wanted.flatMap((d) => d.items));
    take.write(tx, doc, () => model.pieces);
  });
  const after = near();
  return { before, after, wanted, left: compareWithOsm(after, runways, items, at), undo: () => history.undo() };
}

/** A line shorter than a metre is a mistake in the data, and nothing can be joined to it. */
const isUsable = (d: Difference) => d.items.some((i) => i.pts.length === 1 || pathLength(i.pts) >= 1);

/** Pieces that don't hang together with most of the others. Some stands have no taxiway anywhere near. */
const alone = (net: Network) => net.islands.toSorted((a, b) => b.length - a.length).slice(1).flat().length;

const airports = [...itemsOf].filter(([, items]) => items.filter((i) => i.kind === 'taxiway').length >= 20);

for (const [path, items] of airports) {
  test(`${nameOf(path)}: an empty network is filled with the whole airport`, (t) => {
    const { doc } = open('NEW.ese', '[GROUND]\r\n');
    const model = new EseModel(doc);
    const at = items.find((i) => i.kind === 'taxiway')!.pts[0];
    const { after, left, undo } = takeAll(doc, model, [], items, at);
    assert.deepEqual(left.filter((d) => d.kind !== 'moved' && isUsable(d)).map((d) => `${d.kind} ${d.what} ${d.name}`), []);
    assert.ok(alone(after) <= after.taxis.length * 0.05);
    undo();
    assert.equal(doc.sections[1].ids.length, 1);
    t.diagnostic(`${after.taxis.length} pieces, ${alone(after)} of them on their own`);
  });
}

for (const [folder, inside] of Map.groupBy(files.filter((f) => /\.(ese|sct)$/i.test(f)), (f) => f.split('/').slice(0, 2).join('/'))) {
  const load = (path: string) => new LineDoc(path, read(path), { sections: true });
  const largest = (ending: RegExp) => inside.filter((f) => ending.test(f)).sort((a, b) => read(b).length - read(a).length)[0];
  const [ese, sct] = [largest(/\.ese$/i), largest(/\.sct$/i)];
  if (!ese || !sct || missing) continue;
  const model = new EseModel(load(ese));
  const map = new SctModel(load(sct));
  for (const airport of airportsOf(model.pieces, map.points('AIRPORT'), map.runways)) {
    const area = areaOf(airport);
    const here = airports.map(([, items]) => items.filter((i) => i.pts.some((p) => isIn(area, p)))).sort((a, b) => b.length - a.length)[0];
    if (!here || here.filter((i) => i.kind === 'taxiway').length < 20) continue;
    test(`${folder}: what is missing at ${airport.code} is added to its network, and undo brings every byte back`, (t) => {
      const doc = load(ese);
      const { before, after, wanted, left, undo } = takeAll(doc, new EseModel(doc), airport.runways, here, airport);
      assert.deepEqual(left.filter((d) => d.kind === 'missing').map((d) => `${d.what} ${d.name}`), []);
      assert.ok(alone(after) <= alone(before) + (after.taxis.length - before.taxis.length) * 0.05);
      undo();
      assert.deepEqual(doc.toBytes(), read(ese));
      t.diagnostic(`${before.taxis.length} pieces before, ${after.taxis.length} after, ${wanted.length} things were missing, ${alone(before)} pieces on their own before, ${alone(after)} after`);
    });
  }
}

test('there is something to test with', { skip: missing }, () => assert.ok(airports.length > 0));
