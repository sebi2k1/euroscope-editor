import assert from 'node:assert/strict';
import { test } from 'node:test';
import { angleBetween, bearing, distance, towards, type LatLon } from '../src/core/geo/coords.ts';
import { MILE } from '../src/core/geo/units.ts';
import { builtIn, parsePerformance, performanceOf, type Table } from '../src/core/scenario/performance.ts';
import { speedIn, speedText } from '../src/core/scenario/speed-text.ts';
import { landingSpeed, speedAt, trueSpeed, usualVariation } from '../src/core/simulation/airspeed.ts';
import { fly, type Flight } from '../src/core/simulation/fly.ts';
import type { Mover } from '../src/core/simulation/planned-flight.ts';
import { play } from '../src/core/simulation/playback.ts';
import { isTooClose } from '../src/core/simulation/sequence.ts';
import { metresToGo, sampleAt, secondAt, type Track } from '../src/core/simulation/track.ts';
import { wakeMiles, wakeOf, type Scheme } from '../src/core/simulation/wake.ts';
import { openScenario } from './helpers.ts';
import { directionOf, example26, played, RULES, sct, type Changes } from './playing.ts';

/** Playing a scenario: how fast types fly, how one aircraft flies, and what becomes of all of them together. */

const near = (value: number, want: number, by: number, what = '') => assert.ok(Math.abs(value - want) <= by, `${what} ${value.toFixed(3)} instead of ${want}`);

test('EuroScope’s table of speeds is read, with Mach numbers where it has no speed', () => {
  const table = parsePerformance(
    ['; made up', 'PERFLINE:30:1:1:1:0:0:0:1:1', 'PERFAC', 'PERFLINE:30:1:1:1:0:0:0:1:1', 'PERFAC:XX4', 'PERFLINE:30:180:180:1500:0:0:0:4000:130', 'PERFAC:XX1', 'PERFLINE:300:290:0:290:0:78:0:1500:2500', 'PERFLINE:30:200:220:180:0:0:0:3000:1500', 'PERFLINE:50:1:2', 'PERFAC:XX2', 'PERFAC:xx3', 'PERFLINE:30:100:100:90:0:0:0:500:500', 'PERFAC:XX3', 'PERFLINE:30:110:110:90:0:0:0:500:500'].join('\r\n'),
  );
  // XX4 would fly at 1500 knots, so someone mistyped it.
  assert.deepEqual([...table.keys()], ['XX1', 'XX3']);
  assert.deepEqual(table.get('XX1'), [
    { level: 30, climb: 200, cruise: 220, descent: 180, up: 3000, down: 1500 },
    { level: 300, climb: 290, cruise: -78, descent: 290, up: 1500, down: 2500 },
  ]);
  assert.equal(table.get('XX3')![0].climb, 110, 'the later one counts');
});

test('an unknown type flies like a similar one, and the first table that has it counts', () => {
  assert.ok(builtIn().size > 400);
  const own: Table = new Map([['A320', [{ level: 30, climb: 1, cruise: 1, descent: 1, up: 1, down: 1 }]]]);
  assert.equal(performanceOf('A320', [own, builtIn()], false).rows, own.get('A320'));
  assert.equal(performanceOf('A321', [own, builtIn()], false).rows, builtIn().get('A321'));
  assert.deepEqual(['B77L', 'C25A', 'NONE'].map((type) => performanceOf(type, [builtIn()], false).like), ['B772', 'C525', 'A320']);
  assert.equal(performanceOf('NONE', [builtIn()], true).like, 'C172');
});

test('speeds are read and shown as people write them', () => {
  const read = { 250: 250, ' 180 kt ': 180, 'M.78': -78, '.8': -80, '0,785': undefined, '0,78': -78, M078: -78, m78: -78, 'M2.02': -202, 'M.05': undefined, 15: undefined, 700: undefined, '-200': undefined, '': undefined, fast: undefined };
  for (const [text, speed] of Object.entries(read)) assert.equal(speedIn(text), speed, text);
  assert.deepEqual([250, -78, -80, -102].map(speedText), ['250', 'M.78', 'M.80', 'M1.02']);
  for (const [type, rows] of builtIn()) for (const r of rows) for (const speed of [r.climb, r.cruise, r.descent]) assert.equal(speedIn(speedText(speed)), speed, `${type} ${speed}`);
});

test('indicated speeds and Mach numbers become true speeds', () => {
  // At this height, 300 knots and Mach .78 are the same: the crossover altitude in every book on airliners.
  near(trueSpeed(300, 29_314), trueSpeed(-78, 29_314), 0.1);
  near(trueSpeed(250, 0), 250, 0.01);
  near(trueSpeed(-78, 40_000), 0.78 * 573.6, 0.1);
  const [low, high] = [
    { level: 30, climb: 200, cruise: 240, descent: 180, up: 3000, down: 1500 },
    { level: 50, climb: 220, cruise: 240, descent: 200, up: 3000, down: 1500 },
  ];
  near(speedAt([low, high], 'climb', 4000), (trueSpeed(200, 4000) + trueSpeed(220, 4000)) / 2, 0.01);
  near(speedAt([low, high], 'descent', 1000, 7), trueSpeed(187, 1000), 0.01, 'the lowest row also counts below its level');
  near(speedAt([low, high], 'descent', 1000, -200), trueSpeed(90, 1000), 0.01, 'a slow pilot doesn’t stop in the air');
  assert.equal(landingSpeed([low, high]), 120);
  assert.equal(usualVariation([low, high]), 12);
});

const planeOf = (type: string) => {
  const p = openScenario(example26).plane('MUS7');
  return { ...p, plan: { ...p.plan!, type } };
};

test('types have their wake turbulence category, also when the flight plan says something else', () => {
  const category = (scheme: Scheme) => (type: string) => wakeOf(planeOf(type), scheme);
  const types = ['A388', 'B744', 'A306', 'B752', 'A320', 'B738/L', 'E190', 'SF34', 'C172', 'H/B77F/L'];
  assert.deepEqual(types.map(category('ICAO')).join(''), 'JHHMMMMMLH');
  assert.deepEqual(types.map(category('RECAT-EU')).join(''), 'ABCCDDEFFB');
  // Nobody knows this type, so what the plan says is all there is.
  assert.deepEqual(['H/QQQQ/L', 'QQQQ/L-SDE', 'QQQQ/L', 'QQQQ'].map(category('ICAO')).join(''), 'HLMM');
  assert.deepEqual([wakeMiles('H', 'M', 'ICAO'), wakeMiles('M', 'L', 'ICAO'), wakeMiles('M', 'H', 'ICAO')], [5, 5, 0]);
  assert.deepEqual([wakeMiles('A', 'F', 'RECAT-EU'), wakeMiles('B', 'D', 'RECAT-EU'), wakeMiles('E', 'D', 'RECAT-EU')], [8, 4, 0]);
});

const west = directionOf(openScenario(example26).now())('26')!;
const course = bearing(west.from, west.to);
/** A place some miles before the threshold, and miles to the right of the centre line as seen when landing. */
const before = (along: number, right = 0): LatLon => towards(towards(west.from, course + 180, along * MILE), course + 90, right * MILE);
const beside = (p: LatLon): number => Math.abs(distance(p, west.from) * Math.sin((bearing(west.from, p) - course) * (Math.PI / 180)));

const ELEVATION = 100;
const A320 = builtIn().get('A320')!;
const FAST = trueSpeed(landingSpeed(A320), ELEVATION);
const flight = (f: Partial<Flight>): Flight => ({ start: 0, at: before(12), altitude: 3000, way: [], rows: A320, ...f });
const inside = (track: Track) => track.samples.filter((_, i) => track.arrival === undefined || track.start + i * 2 < track.arrival);

test('on final it slows down to its landing speed and follows the glide path to the threshold', () => {
  const track = fly(flight({ lands: west }), ELEVATION, 3600);
  near(track.total / MILE, 12, 0.05, 'miles');
  const down = sampleAt(track, track.arrival!)!;
  near(down.speed, FAST, 1, 'speed over the threshold');
  near(down.altitude, ELEVATION + 50, 25, 'altitude over the threshold');
  near(distance(down, west.from), 0, 100, 'metres from the threshold');
  for (const miles of [3.5, 2, 1]) near(sampleAt(track, secondAt(track, miles * MILE))!.speed, FAST, 2, `speed ${miles} miles out`);
  // 3° are 318 feet a mile.
  near(sampleAt(track, secondAt(track, 5 * MILE))!.altitude, ELEVATION + 50 + 5 * 318, 60, 'altitude 5 miles out');
  const samples = inside(track);
  assert.ok(samples.every((s, i) => i === 0 || (s.altitude <= samples[i - 1].altitude && s.speed <= samples[i - 1].speed + 0.01)), 'it never climbs nor gets faster');
  assert.ok(samples.every((s) => beside(s) < 20));
  // It rolls out on the runway and is gone after a while.
  const last = track.samples[track.samples.length - 1];
  assert.equal(last.speed, 0);
  assert.ok(distance(last, west.from) < distance(west.from, west.to) && beside(last) < 20);
  near(track.start + (track.samples.length - 1) * 2 - track.arrival!, 50, 4, 'seconds on the runway');
});

test('it flies along the points, comes out of the turns on its next leg and is down in time', () => {
  // Downwind, base and final, with turns through north.
  const way = [before(2, -6), before(14, -6), before(14, 0), before(9, 0)].map((at, i) => ({ at, altitude: i === 3 ? 2900 : undefined }));
  const track = fly(flight({ at: before(-15, -6), altitude: 7000, way, lands: west }), ELEVATION, 3600);
  assert.ok(track.arrival! > 0);
  for (const [i, { at }] of way.entries()) assert.ok(Math.min(...track.samples.map((s) => distance(s, at))) < 1.2 * MILE, `point ${i}`);
  near(sampleAt(track, secondAt(track, 9 * MILE))!.altitude, 2900, 50, 'altitude at the last point');
  // The way is a little shorter than the lines between the points, because it cuts the corners.
  const lines = [before(-15, -6), ...way.map((p) => p.at), west.from].reduce((sum, p, i, all) => (i === 0 ? 0 : sum + distance(all[i - 1], p)), 0);
  assert.ok(track.total < lines && track.total > lines * 0.94, `${track.total} of ${lines}`);
  // On final it is on the centre line.
  const final = track.samples.filter((_, i) => track.start + i * 2 > secondAt(track, 8 * MILE) && track.start + i * 2 < track.arrival!);
  assert.ok(final.length > 20 && final.every((s) => beside(s) < 60 && angleBetween(s.heading, course) < 3));
  const headings = Array.from({ length: Math.floor(track.arrival!) }, (_, second) => sampleAt(track, second)!.heading);
  assert.ok(headings.every((heading, i) => i === 0 || angleBetween(heading, headings[i - 1]) < 5), 'it turns evenly');
});

test('it goes at once to what it is told, and from there to the altitude of the next point', () => {
  const track = fly(flight({ at: before(40), altitude: 10_000, request: 5000, way: [{ at: before(9), altitude: 2900 }], lands: west }), ELEVATION, 3600);
  const altitude = (miles: number) => sampleAt(track, secondAt(track, miles * MILE))!.altitude;
  assert.ok(altitude(25) < 5000 && altitude(25) > 4500, `${altitude(25)} ft 25 miles out`);
  near(altitude(9), 2900, 50, 'altitude at the point');
});

test('it turns over a point when the next one lies back or close by', () => {
  /** How near it comes to each point, in miles. */
  const flown = (...points: LatLon[]) => {
    const track = fly(flight({ at: before(20), way: points.map((at) => ({ at })) }), ELEVATION, 3600);
    return { track, miles: points.map((at) => Math.min(...track.samples.map((s) => distance(s, at))) / MILE) };
  };
  const back = flown(before(-10), before(5, 0.5));
  assert.ok(back.miles.every((m) => m < 0.1), String(back.miles));
  // Nobody can turn to the second point here. It goes on to the third, not round and round.
  const close = flown(before(-10), before(-10, 1), before(-30, 1));
  assert.ok(close.miles[0] < 0.1 && close.miles[2] < 0.1, String(close.miles));
  near(close.track.total / MILE, 50, 2, 'miles flown');
  // With more room it cuts the corner.
  const wide = flown(before(-10), before(-10, 8));
  assert.ok(wide.miles[0] > 0.3 && wide.miles[0] < 1 && wide.miles[1] < 0.1, String(wide.miles));
});

test('from beside the runway it finds to the final by itself', () => {
  for (const [along, right] of [[10, 4], [10, -4], [5, 3], [2, 5], [-4, 5]]) {
    const track = fly(flight({ at: before(along, right), lands: west }), ELEVATION, 3600);
    const down = track.arrival === undefined ? undefined : sampleAt(track, track.arrival);
    assert.ok(down && beside(down) < 150 && angleBetween(down.heading, course) < 10, `from ${along}, ${right}`);
  }
});

test('a departure rolls, turns after the end of the runway and climbs to what it is told', () => {
  const way = [before(-6), before(-12, 8), before(-20, 20)].map((at) => ({ at }));
  const track = fly(flight({ at: west.from, altitude: ELEVATION, way, leaves: west, request: 5000 }), ELEVATION, 1800);
  const [first] = track.samples;
  assert.deepEqual([first.speed, first.altitude, first.heading], [0, ELEVATION, course]);
  const lift = track.samples.findIndex((s) => s.altitude > ELEVATION);
  near(track.samples[lift].speed, FAST, 12, 'speed when it takes off');
  assert.ok(track.samples[lift].flown < distance(west.from, west.to), 'on the runway');
  const turns = track.samples.find((s) => angleBetween(s.heading, course) > 1)!;
  assert.ok(turns.flown > distance(west.from, west.to) && turns.altitude >= ELEVATION + 500);
  assert.equal(Math.round(Math.max(...track.samples.map((s) => s.altitude))), 5000);
  for (const { at } of way) assert.ok(Math.min(...track.samples.map((s) => distance(s, at))) < MILE);
  near(track.arrival!, track.start + (track.samples.length - 1) * 2, 2, 'ends at its last point');
});

test('every type of the public table takes off and lands', () => {
  for (const [type, rows] of builtIn()) {
    const off = fly(flight({ at: west.from, altitude: ELEVATION, way: [{ at: before(-40) }], leaves: west, request: 3000, rows }), ELEVATION, 1800);
    const lift = off.samples.findIndex((s) => s.altitude > ELEVATION);
    assert.ok(lift > 0 && lift < 60 && off.samples[off.samples.length - 1].altitude > ELEVATION + 1000, `${type} takes off`);
    const track = fly(flight({ lands: west, rows }), ELEVATION, 3600);
    const down = track.arrival === undefined ? undefined : sampleAt(track, track.arrival);
    assert.ok(down && down.speed > 15 && down.speed < 220, `${type} lands at ${down?.speed} knots`);
  }
});

test('one that has nowhere to go flies straight on, as fast and as high as it is', () => {
  const track = fly(flight({ way: [], start: 60 }), ELEVATION, 660);
  assert.deepEqual([track.arrival, track.samples.length], [undefined, 301]);
  assert.ok(track.samples.every((s) => s.altitude === 3000 && s.heading === track.samples[0].heading));
  assert.deepEqual([sampleAt(track, 59), sampleAt(track, 661)], [undefined, undefined], 'before and after');
});

test('arrivals land one after the other, and each knows how far it is behind the one ahead', () => {
  const { landings, arrivals, end, track } = played();
  assert.deepEqual([...arrivals.keys()], ['26']);
  assert.deepEqual(landings.map((a) => [a.plane.callsign, a.wake]), [['MUS88', 'M'], ['XMP20K', 'M'], ['MUS31', 'M']]);
  assert.equal(landings[0].gap, undefined);
  for (const [i, { at, gap }] of landings.entries()) {
    if (!gap) continue;
    const ahead = landings[i - 1];
    assert.deepEqual([gap.ahead, gap.seconds, gap.needed], [ahead.plane, at - ahead.at, 3]);
    near(gap.miles!, metresToGo(track(landings[i].plane.callsign)!, ahead.at)! / MILE, 0.001);
    const [least, most] = gap.range();
    assert.ok(least! < gap.miles! && gap.miles! < most!, `${least} ${gap.miles} ${most}`);
    assert.equal(isTooClose(gap), false);
  }
  // The last one is still seen on the runway.
  near(end, landings[2].at + 50, 0.01);
  assert.equal(track('FOLLOW1'), undefined, 'vehicles stay where they are');
});

test('one minute later on the same way is one minute behind at the runway, which is too close', () => {
  // The same type, so that they fly the same way.
  const close: Changes = [['START:6', 'START:1'], ['$FPXMP20K:*A:I:AT76', '$FPXMP20K:*A:I:A321']];
  const [, second] = played(close).landings;
  assert.equal(second.plane.callsign, 'XMP20K');
  near(second.gap!.seconds, 60, 0.5);
  const speed = trueSpeed(landingSpeed(builtIn().get('A321')!), 3);
  near(second.gap!.miles!, speed / 60, 0.05, 'a minute at landing speed');
  assert.deepEqual([second.gap!.needed, isTooClose(second.gap)], [3, true]);
  assert.equal(isTooClose(played(close, { radar: 2 }).landings[1].gap), false);
  // Pilots who all fly the same speed leave no range.
  const steady = played([...close, [/INITIALPSEUDOPILOT/g, 'IASVARIATION:0\r\nINITIALPSEUDOPILOT']]).landings[1].gap!;
  assert.deepEqual(steady.range(), [steady.miles, steady.miles]);
});

test('behind a heavy one it takes more', () => {
  const heavy: Changes = [['$FPMUS88:*A:I:A321', '$FPMUS88:*A:I:A306']];
  assert.deepEqual([played(heavy).landings[1].gap!.needed, played(heavy, { scheme: 'RECAT-EU' }).landings.map((a) => a.wake)], [5, ['C', 'E', 'D']]);
  assert.equal(played(heavy, { scheme: 'RECAT-EU' }).landings[1].gap!.needed, 4);
});

test('a scenario’s own speeds count', () => {
  const slow = 'PERFAC:A321\r\nPERFLINE:30:150:150:120:0:0:0:1500:1500\r\nPERFAC:XX\r\n';
  const [usual, own] = [played(), played([['AIRPORT_ALT', `${slow}AIRPORT_ALT`]])];
  assert.ok(own.landings[0].at > usual.landings[0].at + 120);
  near(sampleAt(own.track('MUS88')!, own.landings[0].at)!.speed, 80, 1);
});

test('types that no table has are told, with those that they fly like', () => {
  assert.equal(played().alike.size, 0);
  const { alike } = played([['$FPMUS88:*A:I:A321', '$FPMUS88:*A:I:b77f'], ['$FPXMP20K:*A:I:AT76', '$FPXMP20K:*A:I:QQQQ/L-SDE']]);
  assert.deepEqual([...alike], [['B77F', 'B772'], ['QQQQ', 'C172']]);
});

test('departures follow one another, but not in front of an arrival', () => {
  const minutes = (p: ReturnType<typeof played>) => ['MUS12A', 'XMP415', 'MUS7'].map((c) => p.takeOffs.get(p.id(c))! / 60);
  assert.deepEqual(minutes(played()), [0, 2, 4]);
  assert.deepEqual(minutes(played([], { between: 3 })), [0, 3, 6]);
  // MUS7 is ready in minute 7, about a minute before MUS88 lands.
  const waits = played([['START:4', 'START:7']]);
  near(waits.landings[0].at / 60, 8.3, 0.3);
  near(waits.takeOffs.get(waits.id('MUS7'))!, waits.landings[0].at + 50, 0.01);
  // Neither does one take off towards an arrival.
  const towardsIt = played([['START:4', 'START:7']], {}, (m) => (m.plane.callsign === 'MUS7' ? { ...m, runway: '08' } : m));
  near(towardsIt.takeOffs.get(towardsIt.id('MUS7'))!, towardsIt.landings[0].at + 50, 0.01);
  const track = waits.track('MUS7')!;
  assert.equal(track.start, waits.takeOffs.get(waits.id('MUS7')));
  assert.ok(distance(track.samples[0], west.from) < 1, 'it begins at the threshold');
  assert.equal(Math.round(Math.max(...track.samples.map((s) => s.altitude))), 5000, 'up to its requested altitude');
  // Two departures don’t roll towards each other.
  assert.deepEqual(minutes(played([], {}, (m) => (m.plane.callsign === 'XMP415' ? { ...m, runway: '08' } : m))), [0, 2, 4]);
  // Another runway next to it has nothing to do with these.
  const parallel = played([['START:4', 'START:7'], ['ILS08:', 'ILS26R:55.2060332:5.4402117:55.2019776:5.4000000\r\nILS08:']], {}, (m) => (m.plane.callsign === 'MUS7' ? { ...m, runway: '26R' } : m));
  assert.equal(parallel.takeOffs.get(parallel.id('MUS7')), 7 * 60);
  // Without a runway it stays.
  const stays = played([], {}, (m) => ({ ...m, runway: undefined }));
  assert.deepEqual([stays.takeOffs.size, stays.track('MUS7')], [0, undefined]);
});

test('a departure climbs to its first altitude, on to those of its route, and is there until the end', () => {
  const p = played([['OSTRA/5000 MITTA', 'OSTRA/7000 MITTA']]);
  for (const [callsign, most] of [['MUS12A', 5000], ['MUS7', 7000]] as const) {
    const altitudes = p.track(callsign)!.samples.map((s) => s.altitude);
    assert.ok(altitudes.every((feet, i) => i === 0 || feet >= altitudes[i - 1]), `${callsign} goes down`);
    assert.equal(sampleAt(p.track(callsign)!, p.end)!.altitude, most);
  }
  // Too slow to be there in time, it goes on to the altitude after the point.
  const steep = played([['$ROUTE:ZZ261 ZZ264 OSTRA/5000 MITTA FERNA', '$ROUTE:ZZ261/9000 ZZ264 OSTRA MITTA FERNA']]);
  assert.equal(sampleAt(steep.track('MUS7')!, steep.end)!.altitude, 9000);
});

test('traffic that ends in the air arrives at its last point, where nothing is too close', () => {
  const p = played([[/ZZ415 ILS26/g, 'ZZ415'], ['START:6', 'START:1']]);
  assert.deepEqual([...p.arrivals.keys()], ['ZZ415']);
  const list = p.arrivals.get('ZZ415')!;
  assert.deepEqual([list.length, list[1].gap!.needed, isTooClose(list[1].gap)], [3, 0, false]);
  assert.ok(distance(sampleAt(p.track('MUS88')!, list[0].at)!, sct.place('ZZ415')!) < MILE);
});

test('without a known point an arrival flies on, and it is followed for some minutes', () => {
  const p = played([[/\$ROUTE:ZZ410[^\r]*/, '$ROUTE:NOWHERE']]);
  assert.deepEqual([p.landings.length, p.track('MUS31')!.arrival], [2, undefined]);
  assert.ok(p.end >= (9 + 6) * 60);
  const parked = openScenario(example26).now().planes.filter((x) => x.callsign === 'MUS7').map((plane): Mover => ({ plane, role: 'departure', path: [] }));
  assert.equal(play(openScenario(example26).now(), parked, () => undefined, [builtIn()], RULES).end, 0, 'nothing moves');
});

test('points that only have the same name aren’t flown to, but those of a long way round are', () => {
  const via = (...places: LatLon[]) => played([], {}, (m) => (m.plane.callsign === 'MUS88' ? { ...m, path: [...places.map((at, i) => ({ name: `FAR${i}`, altitude: '', at })), ...m.path] } : m)).landings.find((a) => a.plane.callsign === 'MUS88')!.at;
  const direct = played().landings[0].at;
  near(via({ lat: 50, lon: 9 }), direct, 0.01, 'one in another country');
  near(via({ lat: 48, lon: 9 }, { lat: 47.5, lon: 9.5 }), direct, 0.01, 'two of them in a row');
  assert.ok(via({ lat: 53.8, lon: 5.5 }) > direct + 30 * 60, '80 miles there and back');
});

test('an altitude below the airport counts for nothing', () => {
  const low = played([[/REQALT:ZZ415:3000/, 'REQALT:ZZ415:0']]);
  near(low.landings[0].at, played().landings[0].at, 30);
  const high = played([['AIRPORT_ALT:3.0', 'AIRPORT_ALT:1500'], ['ZZ414 ZZ415 ILS26', 'ZZ414/100 ZZ415/0 ILS26']]);
  const track = high.track('MUS88')!;
  assert.ok(track.samples.every((s) => s.altitude >= 1500));
  near(sampleAt(track, track.arrival!)!.altitude, 1550, 25);
});

test('nobody is followed for longer than three hours, however late the last one starts', () => {
  const p = played([['START:9', 'START:99999']], {}, (m) => (m.plane.callsign === 'XMP20K' ? { ...m, role: 'other', path: [] } : m));
  assert.ok(p.end > 99999 * 60);
  assert.deepEqual([p.track('XMP20K')!.samples.length, p.landings.length], [3 * 1800 + 1, 2]);
});
