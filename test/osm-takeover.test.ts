import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distance, type LatLon } from '../src/core/geo/coords.ts';
import type { OsmItem } from '../src/core/osm/items.ts';
import { rename } from '../src/core/osm/takeover/rename.ts';
import { Takeover } from '../src/core/osm/takeover/takeover.ts';
import { beforeRunway, edzz, EDZZ, item, openGround, p, runway, summary, type Points } from './osm-ground.ts';

test('all that is missing at the example airport is added, joined and named like the rest', () => {
  const { compare, airport, history, model, doc, saved } = edzz();
  const before = saved();
  const missing = compare().filter((d) => d.kind === 'missing');
  history.run('take over', (tx) => {
    const take = new Takeover(airport().network, EDZZ.runways, EDZZ.items, airport());
    assert.deepEqual(take.add(missing.flatMap((d) => d.items)), []);
    take.write(tx, doc, () => model.pieces);
  });
  assert.deepEqual(compare().filter((d) => d.kind === 'missing').map(summary), []);
  const { network } = airport();
  const heads = network.taxis.map((t) => [t.name, t.speed, t.flag, t.end].join(':'));
  assert.deepEqual(heads.filter((h) => /^C|^B\/G[19]/.test(h)), ['B/G1:10:1:G1', 'C:15:1:', 'C:15:1:', 'C/G9:10:1:G9', 'C/G10:10:1:G10']);
  assert.ok(heads.includes('A3:15:1:A3_CAT2') && heads.includes('A3:15:1:A3'));
  for (const t of network.taxis.filter((t) => t.name.startsWith('C'))) assert.equal(network.island.get(t), 0);
  // Every line that was there is still there, in its order. Only one got a name for its new end.
  const lines = saved().replace('TAXI:A3:15:1:A3_CAT2', 'TAXI:A3:15:1:A3').split('\r\n');
  let at = -1;
  for (const line of before.split('\r\n')) assert.ok((at = lines.indexOf(line, at + 1)) >= 0, line);
  history.undo();
  assert.equal(saved(), before);
});

test('a missing taxiway is only added where it is missing, and numbered on', () => {
  const { take, heads, net } = openGround([
    ['A/1:20:1', [[0, 0], [300, 0]]],
    ['A/2:20:1', [[300, 0], [600, 0]]],
    ['B/1:30:3', [[0, 200], [600, 200]]],
    // This number belongs to the stand.
    ['B/105:10:1:G105', [[600, 200], [600, 260]]],
  ]);
  const b = item('taxiway', 'B', [[0, 200], [600, 201], [800, 200], [800, 0], [598, 3]]);
  // What has no name over there belongs to the taxiway that it comes from.
  assert.deepEqual(take([b, item('taxiway', '', [[400, 0], [400, 200]])]), []);
  assert.deepEqual(heads(), ['A/1:20:1:', 'A/2:20:1:', 'A/2:20:1:', 'A/3:20:1:', 'B/1:30:3:', 'B/1:30:3:', 'B/105:10:1:G105', 'B/2:30:3:']);
  assert.deepEqual(net().taxis.at(-1)!.pts.map((q) => Math.round(distance(q, p(600, 200)))), [0, 200, 283, 200]);
  assert.equal(net().islands.length, 1);
  assert.deepEqual(take([b]), ['B']);
});

test('a new piece goes on with the names of its taxiway, in the way of the file', () => {
  const cases: [names: string[], want: string][] = [
    [['B/1', 'B/2', 'B/12'], 'B/13'],
    // After such a gap come the numbers of stands.
    [['B/1', 'B/2', 'B/105', 'B/106'], 'B/3'],
    // Here all pieces of a taxiway have the same name.
    [['B/1', 'B/1', 'B/1', 'B/2'], 'B/1'],
    [['B', 'B'], 'B'],
  ];
  for (const [names, want] of cases) {
    const { take, heads } = openGround(names.map((name, i) => [`${name}:20:1`, [[i * 300, 0], [i * 300 + 300, 0]]]));
    assert.deepEqual(take([item('taxiway', 'B', [[0, 0], [0, 400]])]), []);
    assert.equal(heads().at(-1), `${want}:20:1:`);
  }
});

test('stands are named and joined like the nearest one, and only once', () => {
  const { take, heads, net } = openGround([
    ['A/1:20:1', [[0, 0], [100, 0]]],
    ['A/2:20:1', [[100, 0], [500, 0]]],
    ['A/3:20:1', [[500, 0], [600, 0]]],
    ['A/105:8:1:STAND 105', [[100, 0], [100, 60]]],
    ['C/1:20:1', [[600, 0], [600, 300], [0, 300]]],
    ['X1:7:1:R1', [[500, 0], [500, 60]]],
  ]);
  const items = [
    // There already.
    item('stand', '105', [[60, 0], [100, 58]]),
    item('stand', '1', [[500, 0], [500, 58]]),
    item('stand', '106A;106', [[200, 0], [200, 60]]),
    // Only the place itself, and ways in that were drawn the other way round.
    item('stand', '107', [[300, 60]]),
    item('stand', '206', [[200, 240], [200, 299]]),
    item('stand', '2', [[520, 60], [520, 0]]),
    item('stand', '108', [[400, -220], [400, -80]]),
    // Far from everything, and on a taxiway.
    item('stand', '300', [[3000, 0]]),
    item('stand', '301', [[300, 5]]),
  ];
  assert.deepEqual(take(items), ['105', '1', '300', '301']);
  assert.deepEqual(heads(), [
    ...['A/1:20:1:', 'A/2:20:1:', 'A/2:20:1:', 'A/2:20:1:', 'A/2:20:1:', 'A/3:20:1:', 'A/3:20:1:'],
    ...['A/105:8:1:STAND 105', 'A/106A:8:1:STAND 106A', 'A/107:8:1:STAND 107'],
    ...['C/1:20:1:', 'C/1:20:1:', 'C/206:8:1:STAND 206'],
    ...['X1:7:1:R1', 'X2:7:1:R2', 'X108:7:1:R108'],
  ]);
  assert.equal(net().islands.length, 1);
  const stops = net().taxis.filter((t) => t.pts.length === 2 && /10[67]|206|R2/.test(t.end)).map((t) => t.pts.map((q) => Math.round(distance(q, p(0, 0)))));
  assert.deepEqual(stops, [[200, 209], [300, 306], [361, 312], [520, 523]]);
});

test('a stand whose own taxiway is still missing isn’t turned to another one', () => {
  const { take, net } = openGround([['A:20:1', [[0, 0], [600, 0]]]]);
  const items = [item('taxiway', 'B', [[0, 220], [600, 220]]), item('stand', '108', [[400, 220], [400, 140]])];
  assert.deepEqual(take(items, [items[1]]), []);
  const [stand] = net().taxis.filter((t) => t.end !== '');
  assert.ok(distance(stand.pts[stand.pts.length - 1], p(400, 140)) < 1, 'it ends where the nose wheel stops');
});

test('the names of new stands always begin with a letter, and only once with the same one', () => {
  const stand = (ref: string, x: number) => item('stand', ref, [[x, 0], [x, 60]]);
  const added = (there: [string, Points][], items: OsmItem[], wanted: OsmItem[]) => {
    const { take, heads } = openGround([['A:20:1', [[0, 0], [900, 0]]], ...there]);
    const before = heads();
    assert.deepEqual(take(items, wanted), []);
    return heads().filter((h) => !before.includes(h)).map((h) => h.replace(':10:1:', ' '));
  };
  const [a11, twelve, b7, g8] = [stand('A11', 100), stand('12', 200), stand('B7', 300), stand('G8', 400)];
  // OpenStreetMap has the letter too.
  assert.deepEqual(added([['A/11:10:1:A11', [[100, 0], [100, 60]]]], [a11, twelve, b7], [twelve, b7]), ['A/G12 G12', 'A/B7 B7']);
  // It has only the number.
  assert.deepEqual(added([['A/11:10:1:G11', [[100, 0], [100, 60]]]], [stand('11', 100), twelve, b7, g8], [twelve, b7, g8]), ['A/12 G12', 'A/B7 GB7', 'A/8 G8']);
  // It has a letter of its own, and the network puts one more in front.
  assert.deepEqual(added([['A/11:10:1:G11', [[100, 0], [100, 60]]], ['A/G5:10:1:GG5', [[800, 0], [800, 60]]]], [stand('11', 100), stand('G5', 800), g8, twelve], [g8, twelve]), ['A/G8 GG8', 'A/12 G12']);
  // Several names, and zeros in front.
  assert.deepEqual(added([['A/15:10:1:G15', [[100, 0], [100, 60]]]], [stand('5;15', 100), twelve], [twelve]), ['A/12 G12']);
  const [seven, zeroSeven] = [stand('7', 500), stand('07', 500)];
  assert.deepEqual(added([['A/05:10:1:STD05', [[100, 0], [100, 60]]]], [stand('5', 100), twelve, seven], [twelve, seven]), ['A/12 STD12', 'A/07 STD07']);
  assert.deepEqual(added([['A/5:10:1:G5', [[100, 0], [100, 60]]]], [stand('05', 100), twelve, zeroSeven], [twelve, zeroSeven]), ['A/12 G12', 'A/7 G7']);
  assert.deepEqual(added([['A/105:10:1:G105', [[100, 0], [100, 60]]]], [stand('105', 100), zeroSeven], [zeroSeven]), ['A/07 G07']);
  // There is no other stand at all.
  assert.deepEqual(added([], [b7, twelve], [b7, twelve]), ['A/B7 B7', 'A/G12 G12']);
  // Without a name, there is nothing to call the end point.
  assert.deepEqual(openGround([['A:20:1', [[0, 0], [900, 0]]]]).take([stand('', 100), stand(';', 200)]), ['', ';']);
});

test('nothing for aircraft is joined to a road for vehicles only', () => {
  const { take, net, heads } = openGround([['A:20:1', [[0, 0], [600, 0]]], ['V:20:2', [[0, 40], [600, 40]]]], [runway([-500, 300], [900, 300])]);
  take([item('stand', '12', [[200, 80]]), item('taxiway', 'B', [[400, 0], [400, 200]]), item('holding', '', [[100, 44]], beforeRunway)]);
  assert.deepEqual(heads().filter((h) => /^V|G12|^B/.test(h)), ['A/12:10:1:G12', 'V:20:2:', 'B:20:1:']);
  const way = net().taxis.find((t) => t.end === 'G12')!.pts;
  assert.deepEqual(way.map((q) => Math.round(distance(q, p(200, 0)))), [0, 80]);
});

test('a holding point splits the taxiway, and its name goes to the side away from the runway', () => {
  const runways = [runway([-500, 0], [500, 0])];
  const { take, heads, net } = openGround([
    // From the runway and to the runway.
    ['A1:20:1', [[0, 0], [0, 200]]],
    ['A2:20:1', [[100, 200], [100, 0]]],
    ['A3:20:1:HOLD_A3', [[200, 200], [200, 90]]],
    ['A3:20:1', [[200, 90], [200, 0]]],
    ['A:20:1', [[0, 200], [100, 200], [200, 200]]],
  ], runways);
  const ils = { 'holding_position:type': 'ILS' };
  const points = [[1, 90], [99, 90], [200, 92], [203, 150], [300, 90]].map(([x, y], i) => item('holding', `${i}`, [[x, y]], i === 3 ? ils : beforeRunway));
  assert.deepEqual(take(points), ['2', '4']);
  assert.deepEqual(heads(), ['A1:20:1:', 'A1:20:1:HOLD_A1', 'A2:20:1:HOLD_A2', 'A2:20:1:', 'A3:20:1:HOLD_A3_CAT2', 'A3:20:1:HOLD_A3', 'A3:20:1:', 'A:20:1:']);
  assert.deepEqual(net().taxis.filter((t) => t.end !== '').map((t) => Math.round(distance(t.pts.at(-1)!, p(0, 90)))), [0, 100, 209, 200]);
});

test('two holding points split a taxiway that is drawn from the runway, in either order', () => {
  const near = item('holding', 'near', [[0, 90]], beforeRunway);
  const far = item('holding', 'far', [[0, 150]], { 'holding_position:type': 'ILS' });
  for (const points of [[near, far], [far, near]]) {
    const { take, net } = openGround([['A1:20:1', [[0, 0], [0, 400]]]], [runway([-500, 0], [500, 0])]);
    assert.deepEqual(take(points), []);
    const north = (q: LatLon) => Math.round(distance(q, p(0, 0)));
    assert.deepEqual(net().taxis.map((t) => [t.end, north(t.pts[0]), north(t.pts.at(-1)!)]), [['', 0, 90], ['A1', 150, 90], ['A1_CAT2', 400, 150]]);
  }
});

test('holding points are called like the others, with their own taxiway in its place', () => {
  const nameOf = (taxiway: string, end: string) => {
    const { take, net } = openGround([[`${taxiway}:20:1:${end}`, [[0, 200], [0, 90]]], [`${taxiway}:20:1`, [[0, 90], [0, 0]]], ['M:20:1', [[100, 200], [100, 0]]]], [runway([-500, 0], [500, 0])]);
    take([item('holding', '', [[100, 90]], beforeRunway)]);
    return net().taxis.map((t) => t.end).filter((e) => e !== '' && e !== end).join();
  };
  assert.deepEqual([['L', 'HOLD_L'], ['D', 'HOLD_D'], ['H', 'HOLDH'], ['A1', 'A1'], ['N north', 'STOP N north 27'], ['L', 'HOLD'], ['A1', 'A1H'], ['A1', 'A12H']].map(([taxiway, end]) => nameOf(taxiway, end)), ['HOLD_M', 'HOLD_M', 'HOLDM', 'M', 'STOP M 27', 'M', 'MH', 'M']);
});

test('new pieces that end nowhere go on along the other taxiways until they are connected', () => {
  const { take, heads, net } = openGround([['A:20:1', [[0, 0], [600, 0]]]]);
  const items = [item('taxiway', 'B', [[300, 1], [300, 50], [300, 100]]), item('taxiway', 'C', [[300, 100], [500, 100]]), item('taxiway', 'Z', [[3000, 0], [3000, 300]])];
  assert.deepEqual(take(items, [items[1]]), []);
  assert.deepEqual(heads(), ['A:20:1:', 'A:20:1:', 'C:20:1:', 'B:20:1:']);
  assert.equal(net().islands.length, 1);
  // Z is too far away for that.
  assert.deepEqual(take(items, [items[2]]), []);
  assert.equal(net().islands.length, 2);
});

test('an empty network can be filled from OpenStreetMap', () => {
  const { take, net, compare, history, saved } = openGround('[GROUND]\n', EDZZ.runways);
  assert.deepEqual(take(EDZZ.items.filter((i) => i.kind !== 'runway' && i.kind !== 'paved' && i.kind !== 'building')), []);
  assert.equal(net().islands.length, 1);
  assert.deepEqual(compare(EDZZ.items).map(summary), []);
  const inDegreesMinutesSeconds = /^COORD:[NS]\d{3}\.\d\d\.\d\d\.\d{3}:[EW]\d{3}\.\d\d\.\d\d\.\d{3}$/;
  assert.deepEqual(saved().split('\n').filter((line) => line.startsWith('COORD') && !inDegreesMinutesSeconds.test(line)), []);
  history.undo();
  assert.equal(saved(), '[GROUND]\n');
});

test('pieces get the names of OpenStreetMap, numbered on, and undo gives back the old ones', () => {
  const { history, doc, compare, net, saved, heads } = openGround([
    ['A/1:20:1', [[0, 0], [300, 0]]],
    ['A/2:20:1', [[300, 0], [600, 0]]],
    ['C3/1:20:1', [[0, 0], [0, 200]]],
    ['C3/2:20:1', [[0, 200], [0, 400]]],
    ['E2/1:20:1', [[600, 0], [600, 400]]],
    ['A/35:10:1:G35', [[300, 0], [300, 60]]],
    ['A/35.2:10:1:G35', [[300, 120], [300, 62]]],
    ['A/G36:10:1:G36', [[400, 0], [400, 60]]],
    ['X:10:1:G37', [[500, 0], [500, 60]]],
    ['A/38:10:1:G38', [[550, 0], [550, 60]]],
  ]);
  const before = saved();
  const stand = (ref: string, x: number) => item('stand', ref, [[x, 0], [x, 60]]);
  const items = [item('taxiway', 'A', [[0, 0], [600, 0]]), item('taxiway', 'E2;E3', [[0, 0], [0, 400]]), item('taxiway', 'E2', [[600, 0], [600, 400]]), stand('41', 300), stand('42', 400), stand('43', 500), stand('38', 550)];
  const found = compare(items);
  assert.deepEqual(found.map(summary), ['renamed taxiway C3 400 E2;E3,E2;E3', 'renamed stand G35 41,41', 'renamed stand G36 42', 'renamed stand G37 43']);
  history.run('rename', (tx) => {
    for (const d of found) rename(tx, doc, net(), items, d);
  });
  assert.deepEqual(heads(), ['A/1:20:1:', 'A/2:20:1:', 'E2/2:20:1:', 'E2/3:20:1:', 'E2/1:20:1:', 'A/41:10:1:G41', 'A/41.2:10:1:G41', 'A/G42:10:1:G42', 'X:10:1:G43', 'A/38:10:1:G38']);
  assert.deepEqual(compare(items), []);
  history.undo();
  assert.equal(saved(), before);
});

test('a stand is moved with its way in, and every other line stays', () => {
  const { history, doc, model, compare, net, saved } = openGround([
    ['A:20:1', [[0, 0], [300, 0], [600, 0]]],
    ['5:10:1:G5 ; far off', [[300, 0], [310, 20], [300, 60]]],
    ['6:10:1:G6', [[600, 0], [600, 60]]],
  ]);
  const before = saved();
  const items = [item('taxiway', 'A', [[0, 0], [600, 0]]), item('stand', '5', [[340, 0], [340, 80]]), item('stand', '6', [[600, 0], [600, 60]])];
  const [d, ...others] = compare(items);
  assert.deepEqual([d, ...others].map(summary), ['moved stand G5 40']);
  history.run('move', (tx) => {
    const take = new Takeover(net(), [], items, p(0, 0));
    assert.ok(take.move(d.pieces[0], d.items[0]));
    assert.equal(take.write(tx, doc, () => model.pieces).length, 1);
  });
  assert.deepEqual(compare(items), []);
  assert.deepEqual(net().taxis.map((t) => [t.name, t.end, t.pts.length]), [['A', '', 3], ['A', '', 2], ['5', 'G5', 2], ['6', 'G6', 2]]);
  assert.ok(saved().includes('TAXI:5:10:1:G5 ; far off\n'));
  history.undo();
  assert.equal(saved(), before);
});

test('a stand that another piece ends at isn’t moved, because that would lose its connection', () => {
  const pieces: [string, Points][] = [['A:20:1', [[0, 0], [600, 0]]], ['A/5:10:1:G5', [[300, 0], [300, 100]]]];
  const stand = item('stand', '5', [[340, 0], [340, 80]]);
  const isMoved = (...more: [string, Points][]) => {
    const network = openGround([...pieces, ...more]).net();
    return new Takeover(network, [], [stand], p(0, 0)).move(network.taxis[1], stand);
  };
  assert.deepEqual([isMoved(), isMoved(['B/5:10:1', [[300, 100], [300, 200]]]), isMoved(['V:20:2', [[0, 100], [300, 100]]])], [true, false, false]);
});

test('a point that stays where it is stays as it is written', () => {
  const { history, doc, model, net, saved } = openGround('[GROUND]\nTAXI:A:20:1\nCOORD:48.0:11.0\nCOORD:48.0:11.02\nTAXI:5:10:1:G5\nCOORD:48.0:11.0040 ; from A\nCOORD:48.0010:11.0040\n');
  const stand: OsmItem = { ...item('stand', '5', []), pts: [{ lat: 48, lon: 11.004 }, { lat: 48.0015, lon: 11.004 }] };
  history.run('move', (tx) => {
    const take = new Takeover(net(), [], [stand], p(0, 0));
    assert.ok(take.move(net().taxis[1], stand));
    take.write(tx, doc, () => model.pieces);
  });
  assert.equal(saved().split('G5\n')[1], 'COORD:48.0:11.0040 ; from A\nCOORD:48.0015000:11.0040000\n');
});

test('a stand gets its new name in the same way as the old one', () => {
  const renamed = (head: string, ref: string, known: [string, string][] = []) => {
    const { history, doc, compare, net, heads } = openGround([['Z:20:1', [[0, 0], [900, 0]]], [head, [[100, 0], [100, 60]]], ...known.map(([h], i): [string, Points] => [h, [[300 + i * 90, 0], [300 + i * 90, 60]]])]);
    const items = [item('taxiway', 'Z', [[0, 0], [900, 0]]), item('stand', ref, [[100, 0], [100, 60]]), ...known.map(([, r], i) => item('stand', r, [[300 + i * 90, 0], [300 + i * 90, 60]]))];
    history.run('rename', (tx) => {
      for (const d of compare(items)) rename(tx, doc, net(), items, d);
    });
    return heads()[1].replace(':10:1:', ' ');
  };
  assert.equal(renamed('A/A12:10:1:A12', 'A13'), 'A/A13 A13');
  assert.equal(renamed('A/12:10:1:A12', 'A13'), 'A/13 A13');
  assert.equal(renamed('A/12:10:1:A12', 'B13', [['A/11:10:1:A11', 'A11']]), 'A/B13 B13');
  assert.equal(renamed('12:10:1:G12', '13;14'), '13 G13');
  assert.equal(renamed('12:10:1:G12', 'G13'), '13 G13');
  assert.equal(renamed('12:10:1:G12', 'P7', [['11:10:1:G11', '11']]), 'P7 GP7');
  assert.equal(renamed('P6:10:1:GP6', '7', [['11:10:1:G11', '11']]), '7 G7');
  assert.equal(renamed('07:10:1:G07', '12', [['05:10:1:G05', '5']]), '12 G12');
  assert.equal(renamed('07:10:1:G07', '8', [['05:10:1:G05', '5']]), '08 G08');
  assert.equal(renamed('A/12:10:1:A12', 'B3', [['11:10:1:G11', '11']]), 'A/B3 B3');
  assert.equal(renamed('B/A:10:1:GA', '12', [['11:10:1:G11', '11']]), 'B/12 G12');
  assert.equal(renamed('12:10:1:G12', 'G8', [['11:10:1:G11', '11'], ['G5:10:1:GG5', 'G5']]), 'G8 GG8');
  assert.equal(renamed('12:10:1:C12', '13', [['11:10:1:G11', '11']]), '13 C13');
  assert.equal(renamed('12:10:1:A12', '13', [['11:10:1:A11', 'A11']]), '13 A13');
});

test('two end points at a stand with two names get one each, but two ways to one end point stay together', () => {
  const items = [item('taxiway', 'A', [[0, 0], [900, 0]]), item('stand', '201;202', [[104, 0], [104, 60]])];
  const renamed = (...ends: string[]) => {
    const pieces = ends.map((end, i): [string, Points] => [`${end.slice(1)}:10:1:${end}`, [[100 + 4 * i, 0], [100 + 4 * i, 60]]]);
    const { history, doc, compare, net, heads } = openGround([['A:20:1', [[0, 0], [900, 0]]], ...pieces]);
    for (const _ of ends) history.run('rename', (tx) => compare(items).slice(0, 1).forEach((d) => rename(tx, doc, net(), items, d)));
    return heads().slice(1).map((h) => h.split(':')[3]);
  };
  assert.deepEqual(renamed('G106', 'G107'), ['G201', 'G202']);
  assert.deepEqual(renamed('G106A', 'G106B'), ['G201', 'G202']);
  assert.deepEqual(renamed('G106', 'G106', 'G107'), ['G201', 'G201', 'G202']);
});

test('two stands of one name get a new name each', () => {
  const { history, doc, compare, net, heads } = openGround([['A:20:1', [[0, 0], [900, 0]]], ['105:10:1:G105', [[100, 0], [100, 60]]], ['105:10:1:G105', [[300, 0], [300, 60]]]]);
  const items = [item('taxiway', 'A', [[0, 0], [900, 0]]), item('stand', '201', [[100, 0], [100, 60]]), item('stand', '202', [[300, 0], [300, 60]])];
  const [d, ...others] = compare(items);
  assert.deepEqual([d.pieces.length, others.length], [2, 0]);
  history.run('rename', (tx) => rename(tx, doc, net(), items, d));
  assert.deepEqual(heads().slice(1), ['201:10:1:G201', '202:10:1:G202']);
});
