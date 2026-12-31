import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isIn } from '../src/core/geo/area.ts';
import type { OsmItem } from '../src/core/osm/items.ts';
import { mergeOsm } from '../src/core/osm/merge.ts';
import { isOsm, parseOsm } from '../src/core/osm/read.ts';
import { areaOf, overpassUrl } from '../src/core/osm/request.ts';
import { example } from './helpers.ts';

const xml = (inside: string) => `<?xml version="1.0"?>\n<osm version="0.6">${inside}</osm>`;
const node = (id: number, lat: number, lon: number, inside = '') => `<node id="${id}" lat="${lat}" lon="${lon}">${inside}</node>`;
const tag = (k: string, v: string) => `<tag k="${k}" v="${v}"/>`;
const way = (id: number, nodes: number[], inside: string) => `<way id="${id}">${nodes.map((n) => `<nd ref="${n}"/>`).join('')}${inside}</way>`;
const SQUARE = [node(1, 48, 11), node(2, 48, 11.001), node(3, 48.001, 11.001), node(4, 48.001, 11)].join('');
const TAXIWAY = `${node(8, 48, 11)}${node(9, 48.0005, 11.0005)}${way(90, [8, 9], tag('aeroway', 'taxiway'))}`;
const told = ({ id, kind, ref, pts, closed }: OsmItem) => `${id} ${kind} ${ref || '–'} ${pts.length}${closed ? ' area' : ''}`;

test('an airport is read from the XML that the site and Overpass hand out', () => {
  const { items, time } = parseOsm(new TextDecoder().decode(example('EDZZ.osm')));
  assert.equal(time, '2026-12-01T08:00:00.000Z');
  assert.deepEqual(items.map(told), [
    ...['113 holding A1', '115 holding A2', '118 holding A3', '117 holding A3', '120 holding A4', '122 holding A5'].map((i) => `node/-${i} 1`),
    'way/-201 runway 08/26 5',
    ...['202 taxiway A 7', '203 taxiway A1 3', '204 taxiway A2 5', '205 taxiway A3 4', '206 taxiway A4 5', '207 taxiway A5 3', '208 taxiway B1 2', '209 taxiway B 9', '210 taxiway C 4'].map((i) => `way/-${i}`),
    ...['211 stand 1 2', '212 stand 2 2', '213 stand 3 2', '214 stand 4 2', '215 stand 5 3', '216 stand 6 2', '217 stand 7 2', '218 stand 9 2', '219 stand 10 2'].map((i) => `way/-${i}`),
    'way/-220 paved – 6 area',
    'way/-221 building Terminal 8 area',
    'way/-222 building Hangar 1 4 area',
  ].toSorted());
  assert.deepEqual(items.find((i) => i.ref === 'A1' && i.kind === 'holding')!.pts, [{ lat: 55.1992039, lon: 5.4002454 }]);
});

test('the same airport comes out of every format', () => {
  const pts = [[48, 11], [48.001, 11.001], [48.002, 11.001]];
  const at = pts.map(([lat, lon]) => ({ lat, lon }));
  const tags = { aeroway: 'taxiway', ref: 'A' };
  const nodes = pts.map(([lat, lon], i) => ({ type: 'node', id: i + 1, lat, lon }));
  const files = {
    xml: xml(`${pts.map(([lat, lon], i) => `<node id='${i + 1}' lat='${lat}' lon='${lon}' />`).join('')}<way id='7'><nd ref='1'/><nd ref='2'/><nd ref='3'/><tag k='aeroway' v='taxiway'/><tag k='ref' v='A'/></way>`),
    'xml with places': xml(`<way id="7">${pts.map(([lat, lon], i) => `<nd ref="${i + 1}" lat="${lat}" lon="${lon}"/>`).join('')}${tag('aeroway', 'taxiway')}${tag('ref', 'A')}</way>`),
    json: JSON.stringify({ version: 0.6, elements: [{ type: 'way', id: 7, nodes: [1, 2, 3], tags }, ...nodes] }),
    'json with places': JSON.stringify({ elements: [{ type: 'way', id: 7, nodes: [1, 2, 3], geometry: at, tags }] }),
    geojson: JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', id: 'way/7', properties: tags, geometry: { type: 'LineString', coordinates: pts.map(([lat, lon]) => [lon, lat]) } }] }),
    'geojson with @id': JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { '@id': 'way/7', ...tags }, geometry: { type: 'LineString', coordinates: pts.map(([lat, lon]) => [lon, lat, 440]) } }] }),
  };
  for (const [name, text] of Object.entries(files)) {
    assert.ok(isOsm(text), name);
    const { items } = parseOsm(`\ufeff${text}`);
    assert.deepEqual(items.map(told), ['way/7 taxiway A 3'], name);
    assert.deepEqual(items[0].pts, at, name);
  }
});

test('names, areas and what is out of use are told apart', () => {
  const area = (id: number, tags: string) => way(id, [1, 2, 3, 4, 1], tags);
  const line = (id: number, tags: string) => way(id, [1, 2, 3], tags);
  const text = xml(
    SQUARE +
      line(10, tag('aeroway', 'taxilane') + tag('name', 'Taxiway N &amp; S')) +
      line(11, tag('aeroway', 'taxiway') + tag('ref', 'Twy') + tag('name', 'x')) +
      line(12, tag('aeroway', 'parking_position') + tag('ref', 'Gate 5 > 6')) +
      line(13, tag('aeroway', 'taxiway') + tag('disused', 'yes')) +
      line(14, tag('highway', 'service')) +
      area(20, tag('aeroway', 'taxiway')) +
      area(21, tag('aeroway', 'taxiway') + tag('area', 'yes')) +
      area(22, tag('area:aeroway', 'taxiway')) +
      area(23, tag('building', 'yes')) +
      area(24, tag('building', 'no')) +
      area(25, tag('aeroway', 'parking_position') + tag('ref', '7')),
  );
  assert.deepEqual(parseOsm(text).items.map(told), ['way/10 taxiway N & S 3', 'way/11 taxiway Twy 3', 'way/12 stand 5 > 6 3', 'way/20 taxiway – 5', 'way/21 paved – 4 area', 'way/22 paved – 4 area', 'way/23 building – 4 area', 'way/25 stand 7 4 area']);
});

test('areas of several parts are put together, and their holes left out', () => {
  const more = [node(5, 48.002, 11), node(6, 48.002, 11.001), node(7, 48.0025, 11)].join('');
  const member = (ref: number, role: string) => `<member type="way" ref="${ref}" role="${role}"/>`;
  const relation = (id: number, members: string) => `<relation id="${id}">${members}${tag('type', 'multipolygon')}${tag('aeroway', 'apron')}</relation>`;
  const text = xml(
    SQUARE + more + way(1, [1, 2, 3], '') + way(2, [1, 4, 3], '') + way(3, [5, 6, 7, 5], '') + way(4, [2, 3, 4, 2], '') + way(5, [5, 6], '') +
      relation(30, member(1, 'outer') + member(2, 'outer') + member(3, '') + member(4, 'inner')) +
      relation(31, member(5, 'outer')),
  );
  assert.deepEqual(parseOsm(text).items.map(told), ['relation/30 paved – 3 area', 'relation/30#2 paved – 4 area']);
});

test('stands without their line still have a place', () => {
  const centre = { type: 'way', id: 1, center: { lat: 48, lon: 11 }, nodes: [5, 6], tags: { aeroway: 'parking_position', ref: '12' } };
  assert.deepEqual(parseOsm(JSON.stringify({ elements: [centre] })).items.map(told), ['way/1 stand 12 1']);
  assert.deepEqual(parseOsm(xml(`<way id="1"><center lat="48" lon="11"/><nd ref="5"/>${tag('aeroway', 'parking_position')}</way>`)).items.map(told), ['way/1 stand – 1']);
});

test('only the buildings of the airport are kept', () => {
  const house = (id: number, lat: number) => [0, 1, 2].map((i) => node(id * 10 + i, lat + (i % 2) * 0.0001, 11 + (i >> 1) * 0.0001)).join('') + way(id, [id * 10, id * 10 + 1, id * 10 + 2, id * 10], tag('building', 'yes'));
  const { items } = parseOsm(xml(TAXIWAY + house(50, 48.001) + house(51, 48.02) + house(52, 47.9)));
  assert.deepEqual(items.map(told), ['way/90 taxiway – 2', 'way/50 building – 3 area']);
});

test('files that hold no airport say so', () => {
  const cases: [string, RegExp][] = [
    ['{"elements":[{"type":"way"', /incomplete$/],
    [xml(TAXIWAY).slice(0, -5), /incomplete$/],
    // Overpass ends its answers properly, even if it ran out of time.
    [xml(`${TAXIWAY}<remark> runtime error: Query timed out in "query" at line 1 after 61 seconds. </remark>`), /server gave up/],
    ['{"elements":[],"remark":"runtime error: Query run out of memory"}', /server gave up/],
    ['{"elements":[]}', /no taxiways/],
    ['{"name":"x"}', /no OpenStreetMap data/],
    [xml(`${SQUARE}${way(1, [1, 2, 3, 1], tag('building', 'yes'))}`), /no taxiways/],
  ];
  for (const [text, message] of cases) assert.throws(() => parseOsm(text), message, text);
  for (const text of ['PSEUDOPILOT:ALL\n', '<kml><Document/></kml>', '{"settings":{}}', '']) assert.equal(isOsm(text), false, text);
  assert.ok(isOsm('<?xml version="1.0"?>\n<!-- from JOSM -->\n<osm version="0.6">'));
});

test('files say when their data is from', () => {
  const line = { type: 'way', id: 1, geometry: [{ lat: 48, lon: 11 }, { lat: 48.1, lon: 11 }], tags: { aeroway: 'taxiway' } };
  const feature = { type: 'Feature', properties: { aeroway: 'taxiway' }, geometry: { type: 'LineString', coordinates: [[11, 48], [11, 48.1]] } };
  const edited = TAXIWAY.replace('<node', '<node timestamp="2026-11-02T00:00:00Z"').replace('<way', '<way timestamp="2025-11-01T00:00:00Z"');
  const cases: [string, string | null][] = [
    [xml(`<note>x</note><meta osm_base="2026-12-30T21:05:11Z" areas="2026-12-30T01:00:00Z"/>${edited}`), '2026-12-30T21:05:11.000Z'],
    // The export of the site only has the time of each change.
    [xml(edited), '2026-11-02T00:00:00.000Z'],
    [xml(TAXIWAY), null],
    [JSON.stringify({ osm3s: { timestamp_osm_base: '2026-12-30T21:05:11Z' }, elements: [line] }), '2026-12-30T21:05:11.000Z'],
    [JSON.stringify({ elements: [{ ...line, timestamp: '2026-11-02T00:00:00Z' }] }), '2026-11-02T00:00:00.000Z'],
    [JSON.stringify({ type: 'FeatureCollection', timestamp: '2025-11-12T08:14:31Z', features: [feature] }), '2025-11-12T08:14:31.000Z'],
    // Something else by the same name.
    [JSON.stringify({ type: 'FeatureCollection', timestamp: 1767139200000, features: [feature] }), null],
    [JSON.stringify({ type: 'FeatureCollection', timestamp: 'yesterday', features: [feature] }), null],
  ];
  for (const [text, time] of cases) assert.equal(parseOsm(text).time, time, text);
});

test('files of one airport complete each other, and what is gone since no longer counts', () => {
  /** Taxiways, one for every number, from the west to the east. */
  const file = (name: string, day: string, from: number, to: number, area = true) => ({
    time: `2026-${day}T10:00:00.000Z`,
    areas: area ? [{ south: 48, north: 49, west: from, east: to }] : [],
    items: Array.from({ length: to - from }, (_, i): OsmItem => ({ id: `way/${from + i}`, kind: 'taxiway', ref: name, pts: [{ lat: 48.5, lon: from + i }, { lat: 48.5, lon: from + i + 1 }], closed: false, tags: new Map() })),
  });
  const told = (...files: Parameters<typeof mergeOsm>[0]) => [...Map.groupBy(mergeOsm(files).items, (i) => i.ref)].map(([name, all]) => `${name} ${all.length}`);
  const [west, east, old] = [file('west', '12-01', 0, 60), file('east', '12-16', 50, 100), file('old', '01-01', 0, 105)];
  // The two halves have some taxiways in common. The newer half has them as they are now.
  assert.deepEqual(told(west, east), ['east 50', 'west 49'], 'number 49 leads into the newer half, but isn’t in it');
  assert.deepEqual(told(file('west', '12-01', 0, 60, false), file('east', '12-16', 50, 100, false)), ['east 50', 'west 50']);
  assert.deepEqual(told(east, west, old), ['east 50', 'west 49', 'old 4']);
  assert.equal(mergeOsm([east, old, west]).date, '2026-12-16');
  assert.equal(mergeOsm([]).date, null);
  // Three taxiways are gone since, wherever their number is.
  const fresh = file('fresh', '12-31', 0, 105);
  const less = { ...fresh, items: fresh.items.filter((_, i) => i % 40 !== 7) };
  assert.deepEqual(told(less, west, east, old), ['fresh 102']);
  // Outlines of several ways may be cut off in the newer file.
  const apron: OsmItem = { ...old.items[7], id: 'relation/7', kind: 'paved' };
  assert.deepEqual(told({ ...old, items: [apron] }, { ...fresh, items: [{ ...fresh.items[9], kind: 'paved' }] }), ['fresh 1', 'old 1']);
  // A file of the buildings says nothing about the taxiways.
  assert.deepEqual(told(old, { ...fresh, items: fresh.items.slice(0, 9).map((i): OsmItem => ({ ...i, id: `${i.id}0000`, kind: 'building' })) }), ['fresh 9', 'old 105']);
});

test('files say which area they have all of', () => {
  const bounds = (n: number) => `<bounds minlat="${n}.2" minlon='11' maxlat="${n}.3" maxlon="12" origin="CGImap"/>`;
  assert.deepEqual(parseOsm(xml(`${bounds(48)}${bounds(47)}${TAXIWAY}`)).areas, [48, 47].map((n) => ({ south: n + 0.2, west: 11, north: n + 0.3, east: 12 })));
  // Where a single object lies, and nonsense.
  for (const text of [TAXIWAY.replace('<nd ', `${bounds(48)}<nd `), `<bounds/>${TAXIWAY}`, TAXIWAY]) assert.deepEqual(parseOsm(xml(text)).areas, []);
});

test('what has no number of its own goes by its place', () => {
  const [a, b] = [[[11, 48], [11.001, 48.001]], [[11, 48], [11.002, 48.002]]];
  const file = (...lines: number[][][]) => parseOsm(JSON.stringify({ type: 'FeatureCollection', features: lines.map((coordinates) => ({ type: 'Feature', properties: { aeroway: 'taxiway' }, geometry: { type: 'LineString', coordinates } })) }));
  const files = [file(a, b), file(b)].map((f, i) => ({ ...f, time: `${i}` }));
  assert.equal(mergeOsm(files).items.length, 2);
  assert.equal(new Set(files[0].items.map((i) => i.id)).size, 2);
});

test('an object that comes twice keeps its tags, wherever they are', () => {
  const line = (inside: string) => way(7, [8, 9], inside);
  const nodes = TAXIWAY.slice(0, TAXIWAY.indexOf('<way'));
  const [bare, full] = [line(''), line(tag('aeroway', 'taxiway') + tag('ref', 'A'))];
  for (const text of [nodes + bare + full, nodes + full + bare]) assert.deepEqual(parseOsm(xml(text)).items.map(told), ['way/7 taxiway A 2']);
  const stand = (inside: string) => node(5, 48, 11, inside);
  assert.deepEqual(parseOsm(xml(stand('') + stand(tag('aeroway', 'parking_position') + tag('ref', '5')) + stand(''))).items.map(told), ['node/5 stand 5 1']);
});

test('the area to ask for is the one around the network and the runways', () => {
  const piece = { pts: [{ lat: 48.01, lon: 11.02 }] };
  const at = { lat: 48, lon: 11, pieces: Array(50).fill(piece), runways: [{ ends: [{ lat: 47.99, lon: 10.97 }, { lat: 47.99, lon: 11.01 }] }] };
  const area = areaOf(at);
  assert.deepEqual(Object.values(area).map((n) => Number(n.toFixed(3))), [47.986, 10.963, 48.014, 11.027]);
  assert.ok(isIn(area, piece.pts[0]) && !isIn(area, { lat: 48.02, lon: 11 }));
  // With hardly any network, much of the airport can lie beside what is there.
  assert.deepEqual(Object.values(areaOf({ ...at, pieces: [piece] })).map((n) => Number(n.toFixed(3))), [47.977, 10.95, 48.023, 11.04]);
  // An airport that has only its reference point.
  const bare = areaOf({ lat: 48, lon: 11, pieces: [], runways: [] });
  assert.ok(isIn(bare, { lat: 48.02, lon: 11.03 }) && !isIn(bare, { lat: 48.03, lon: 11 }));
  const url = new URL(overpassUrl(area));
  assert.equal(url.host, 'overpass.private.coffee');
  assert.match(url.searchParams.get('data')!, /^\[out:xml\]\[timeout:60\]\[bbox:47\.986,10\.963,48\.014,11\.027\];\(nwr\["aeroway"\];.*out;$/);
});
