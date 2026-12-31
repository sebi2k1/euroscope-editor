import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pathLength } from '../src/core/geo/path.ts';
import { beforeRunway, edzz, item, openGround, runway, summary } from './osm-ground.ts';

test('what the example airport has differently is found, and nothing else', () => {
  assert.deepEqual(edzz().compare().map(summary), ['renamed taxiway B2 108 C', 'missing taxiway C 145', 'missing stand 9', 'missing stand 10', 'moved stand G5 14', 'extra stand G8', 'missing holding A3']);
});

test('the same lines under the same names are no difference', () => {
  const { compare } = openGround([
    ['A/1:20:1', [[0, 0], [200, 0]]],
    ['A/2:20:1:HOLD_A', [[200, 0], [400, 0]]],
    ['A/3:20:1', [[400, 0], [600, 0]]],
    ['A/G5:10:1:G5', [[200, 0], [200, 60]]],
    ['A/G6:10:1:G6L', [[400, 0], [400, 60]]],
    ['V:20:2', [[0, 0], [0, -300]]],
  ]);
  const items = [
    item('taxiway', 'A west', [[0, 3], [350, 3]]),
    item('taxiway', 'A', [[350, -4], [600, -4]]),
    // Left and right of a stand are still that stand, and larger aircraft stop further on.
    item('stand', '05', [[200, 0], [200, 40]]),
    item('stand', '6R', [[400, 0], [400, 62]]),
    item('holding', '', [[404, 5]], beforeRunway),
    item('holding', '', [[100, 0]], { 'holding_position:type': 'intermediate' }),
  ];
  assert.deepEqual(compare(items).map(summary), []);
});

test('names with a letter are found, and holding points aren’t taken for stands', () => {
  const { compare } = openGround([
    ['A:20:1', [[0, 0], [200, 0]]],
    ['A:20:1:HOLD_A_CAT2', [[200, 0], [400, 0]]],
    ['A:20:1', [[400, 0], [600, 0]]],
    ['5:10:1:G5', [[0, 0], [0, 60]]],
    ['6:10:1:GP6', [[200, 0], [200, 60]]],
  ]);
  const items = [
    item('taxiway', 'A', [[0, 0], [600, 0]]),
    item('stand', '5', [[0, 0], [0, 60]]),
    item('stand', 'P6', [[200, 0], [200, 60]]),
    item('stand', '6', [[200, 0], [200, 60]]),
    item('stand', '2', [[600, 0], [600, 60]]),
    item('holding', '', [[400, 0]], beforeRunway),
  ];
  assert.deepEqual(compare(items).map(summary), ['missing stand 2']);
});

test('what lies outside of the data, or is shorter than one would notice, isn’t told', () => {
  const { compare } = openGround([
    ['A:20:1', [[0, 0], [600, 0]]],
    ['A:20:1', [[600, 0], [600, 30]]],
    ['Z:20:1', [[600, 0], [2000, 0]]],
  ]);
  const own = item('taxiway', 'A', [[0, 0], [600, 0], [640, 20]]);
  assert.deepEqual(compare([own]).map(summary), []);
  assert.deepEqual(compare([own, item('runway', '', [[0, 100], [3000, 100]])]).map(summary), []);
  assert.deepEqual(compare([own, item('runway', '', [[0, -100], [3000, -100], [3000, 100]])]).map(summary), ['extra taxiway Z 1370']);
  // Nor is anything missing in a file that has only buildings.
  assert.deepEqual(compare([{ ...item('building', '', [[0, 0], [9, 9], [0, 9]]), closed: true }]).map(summary), []);
});

test('a taxiway that is missing as a whole is told, however short it is', () => {
  const { compare } = openGround([['A:20:1', [[0, 0], [600, 0]]]]);
  const short = Array.from({ length: 300 }, (_, i) => item('taxiway', `B${i}`, [[i, 500], [i + 2 + i / 7.77, 500 + i / 9.99]]));
  assert.equal(compare(short).filter((d) => d.kind === 'missing').length, 300);
});

test('a road for vehicles only is no taxiway', () => {
  const { compare } = openGround([['A:20:1', [[0, 0], [600, 0]]], ['V:20:2', [[0, 200], [600, 200]]]]);
  const lanes = [item('taxiway', 'A', [[0, 0], [600, 0]]), item('taxiway', 'B', [[0, 200], [600, 200]])];
  assert.deepEqual(compare(lanes).map(summary), ['missing taxiway B 600']);
});

test('a holding point is only missing where a taxiway is, and not on roads for vehicles', () => {
  const { compare } = openGround([['A:20:1', [[0, 0], [600, 0]]], ['V:20:2', [[0, 200], [600, 200]]]]);
  const points = [[300, 9], [300, 200], [300, 400], [300, 600]].map(([x, y]) => item('holding', `${y}`, [[x, y]], beforeRunway));
  const across = item('holding', 'across', [[100, -20], [100, 20]], beforeRunway);
  const lanes = [item('taxiway', 'A', [[0, 0], [600, 0]]), item('taxiway', 'B', [[0, 400], [600, 400]])];
  assert.deepEqual(compare([...lanes, ...points, across]).map(summary), ['missing taxiway B 600', 'missing holding 9', 'missing holding 400', 'missing holding across']);
});

test('a stand with several names goes by each of them', () => {
  const { compare, take, heads } = openGround([['A:20:1', [[0, 0], [600, 0]]], ['105:10:1:G105', [[100, 0], [100, 60]]], ['106:10:1:G106', [[200, 0], [200, 60]]]]);
  const lane = item('taxiway', 'A', [[0, 0], [600, 0]]);
  const stand = (ref: string, x: number) => item('stand', ref, [[x, 0], [x, 60]]);
  assert.deepEqual(compare([lane, stand('104;105', 100), stand('106', 200)]).map(summary), []);
  const others = [lane, stand('105', 100), stand('116,117', 200), stand('118;119', 300)];
  assert.deepEqual(compare(others).map(summary), ['missing stand 118;119', 'renamed stand G106 116,117']);
  assert.deepEqual(take(others, [others[3]]), []);
  assert.equal(heads().at(-1), '118:10:1:G118');
  assert.deepEqual(compare(others).map(summary), ['renamed stand G106 116,117']);
  // B/1 is one name.
  assert.deepEqual(compare([lane, stand('105', 100), stand('106', 200), stand('118', 300), stand('B/105', 400)]).map(summary), ['missing stand B/105']);
});

test('what goes along the runway isn’t missing, but what crosses it is', () => {
  const { compare, take, net } = openGround([['A:20:1', [[0, 100], [600, 100]]]], [runway([-1000, 0], [2000, 0])]);
  const across = item('taxiway', 'C', [[300, 100], [300, -100]]);
  const items = [item('taxiway', 'A', [[0, 100], [600, 100]]), item('taxiway', 'B', [[300, 0], [700, 2]]), across];
  assert.deepEqual(compare(items).map(summary), ['missing taxiway C 161']);
  assert.deepEqual(take(items, [across]), []);
  assert.deepEqual(compare(items).map(summary), []);
  assert.deepEqual(net().taxis.map((t) => Math.round(pathLength(t.pts))), [300, 300, 200]);
});

test('one stand with two ways in is one stand, and one that lies on a taxiway over there is a mistake over there', () => {
  const { compare } = openGround([
    ['N:20:1', [[0, 0], [200, 0]]],
    ['M:20:1', [[0, 140], [200, 140]]],
    ['N/7:10:1:G7*', [[100, 0], [100, 45]]],
    ['M/7:10:1:G7', [[100, 140], [100, 95]]],
    ['N/8:10:1:G8', [[200, 0], [200, 45]]],
  ]);
  const lanes = [item('taxiway', 'N', [[0, 0], [200, 0]]), item('taxiway', 'M', [[0, 140], [200, 140]])];
  assert.deepEqual(compare([...lanes, item('stand', '7', [[100, 140], [100, 97]]), item('stand', '8', [[200, 139.9], [200, 140]])]).map(summary), []);
});
