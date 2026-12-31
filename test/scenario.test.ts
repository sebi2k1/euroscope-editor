import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EditError, type Tx } from '../src/core/files/history.ts';
import { bearing, distance } from '../src/core/geo/coords.ts';
import { checkScenario } from '../src/core/scenario/checks.ts';
import { sidProblems } from '../src/core/scenario/departure-checks.ts';
import * as edit from '../src/core/scenario/edit.ts';
import { expand } from '../src/core/scenario/flight-plan.ts';
import { builtIn, type Phase } from '../src/core/scenario/performance.ts';
import { isScenario } from '../src/core/scenario/read.ts';
import { airportsIn, isOnGround, landsOn, placeOf, routePoints, routeText } from '../src/core/scenario/scenario.ts';
import { sidOf, starOf, tailOf } from '../src/core/scenario/sid-and-star.ts';
import { NavData } from '../src/core/traffic/navdata.ts';
import { planWithStar, withSid } from '../src/core/traffic/reroute.ts';
import { example, openEse, openScenario, openSct, textOf } from './helpers.ts';

const file = () => openScenario(example('EDZZ_TWR_26.txt'));
const sct = openSct(example('EDZZ.sct')).model;
const ese = openEse(example('EDZZ.ese')).model;
const isPoint = (name: string) => sct.place(name) !== undefined;
const procedure = (name: string) => ese.procedures.find((p) => p.name === name)!;
const env = { places: sct.place, procedures: ese.procedures, positions: ese.positions, runways: sct.runways, pieces: ese.pieces };

/** Runs an edit and gives the lines it added and removed. */
function change(f: ReturnType<typeof file>, run: (tx: Tx) => void): string[] {
  const before = f.saved().split('\r\n');
  f.history.run('', run);
  const after = f.saved().split('\r\n');
  const [gone, come] = [[...before], [...after]];
  for (const l of after) if (gone.includes(l)) gone.splice(gone.indexOf(l), 1);
  for (const l of before) if (come.includes(l)) come.splice(come.indexOf(l), 1);
  return [...gone.map((l) => `-${l}`), ...come.map((l) => `+${l}`)];
}

test('a scenario is read line by line, each line for the aircraft above it', () => {
  const s = file().now();
  assert.deepEqual(s.bad, []);
  assert.deepEqual(s.planes.map((p) => [p.callsign, p.start, p.owner]), [
    ['MUS12A', 0, 'ALL'],
    ['MUS7', 4, 'ALL'],
    ['XMP415', 0, 'ALL'],
    ['MUS88', 0, 'ALL'],
    ['XMP20K', 6, 'ALL'],
    ['MUS31', 9, 'ALL'],
    ['FOLLOW1', 0, 'EDZZ_P_GND'],
  ]);
  const [dep] = s.planes;
  assert.deepEqual([dep.plan?.type, dep.plan?.from, dep.plan?.to, dep.plan?.cruise, dep.plan?.route], ['A320', 'EDZZ', 'EDZF', '34000', 'OSTRA Z10 FERNA']);
  assert.deepEqual([dep.request, dep.delay, dep.pilot, dep.taxi], [{ point: '', altitude: '5000' }, ['1', '2'], 'EDZZ_P_TWR', '15']);
  assert.equal(isOnGround(dep, s), true);
  assert.equal(landsOn(s.planes[3].route), '26');
  assert.equal(landsOn(dep.route), null);
  assert.deepEqual(airportsIn(s).slice(0, 1), ['EDZZ']);
  assert.deepEqual([s.altitude?.feet, s.ils.map((i) => i.runway), s.holdings.length, s.routes.map((r) => r.name)], [3, ['26', '08'], 1, ['NORDA1W', 'OSTRA1W']]);
  assert.deepEqual(s.controllers.map((c) => [c.callsign, c.frequency, c.owner]), [
    ['EDZZ_GND', '121.900', 'EDZZ_P_TWR'],
    ['EDZZ_APP', '120.500', 'EDZZ_P_TWR'],
  ]);
  assert.match(s.metar!.text, /^EDZZ 301150Z/);
  assert.deepEqual([dep.variation, s.performance.size], [null, 0]);
});

test('lines that can’t be read are told, and the others still count', () => {
  const cases: [line: string, why: string][] = [
    ['@N:MUS2:1000:1:95.2:5.4:3:0:0:0', 'This aircraft can’t be read.'],
    ['START:4', 'This line comes before any aircraft.'],
    ['@N:MUS1:1000:1:55.2:5.4:3:0:0:0', ''],
    ['START:x', 'This line can’t be read.'],
    ['START:4', ''],
    ['START:5', 'MUS1 already has a line like this.'],
    ['REQALT:SUDEN:high', 'This line can’t be read.'],
    ['ILS26:55.2:5.44:260:', ''],
    ['ILS08:55.2:5.4:55.2:x', 'This runway can’t be read.'],
    ['ILS08:55.2:185.4:80', 'This runway can’t be read.'],
    ['HOLDING:SUDEN:350:2', 'This holding can’t be read.'],
    ['ROUTE:SUDEN1W', 'This route can’t be read.'],
    ['CONTROLLER::121.900', 'This line names nobody.'],
    ['AIRPORT_ALT:three', 'This line can’t be read.'],
    ['WEATHER:good', 'EuroScope doesn’t define this kind of line for scenarios.'],
  ];
  const { doc, now } = openScenario(cases.map(([line]) => line).join('\n'));
  assert.deepEqual(now().bad.map(({ line, why }) => [doc.text(line), why]), cases.filter(([, why]) => why !== ''));
  assert.deepEqual([now().planes.map((p) => [p.callsign, p.start]), now().ils.map((i) => i.runway)], [[['MUS1', 4]], ['26']]);
});

test('a scenario can say how fast its aircraft fly', () => {
  const own = 'PERFAC:A320\r\nPERFLINE:30:230:240:200:0:0:0:3000:1500\r\n';
  const s = openScenario(textOf(example('EDZZ_TWR_26.txt')).replace('AIRPORT_ALT', `${own}AIRPORT_ALT`).replace('START:4', 'START:4\r\nIASVARIATION:7')).now();
  assert.deepEqual([s.bad, s.planes.map((p) => p.variation)], [[], [null, 7, null, null, null, null, null]]);
  assert.deepEqual([...s.performance], [['A320', [{ level: 30, climb: 230, cruise: 240, descent: 200, up: 3000, down: 1500 }]]]);
});

test('the speeds of a type are written into the scenario as a whole, then one by one, and taken out again', () => {
  const f = file();
  const set = (type: string, level: number, phase: Phase, speed: number) =>
    change(f, (tx) => edit.setSpeed(tx, f.doc, f.now(), type, f.now().performance.get(type) ?? builtIn().get(type)!, level, phase, speed));
  assert.deepEqual(set('A320', 30, 'descent', 195), [
    '+PERFAC:A320',
    '+PERFLINE:030:240:240:195:0:0:0:3000:1500',
    '+PERFLINE:050:240:240:210:0:0:0:3000:1687',
    '+PERFLINE:100:250:250:250:0:0:0:3000:1875',
    '+PERFLINE:150:290:290:290:0:0:0:2500:2062',
    '+PERFLINE:200:290:290:290:0:0:0:1900:2250',
    '+PERFLINE:250:290:290:290:0:0:0:1400:2437',
    '+PERFLINE:300:0:0:0:078:079:078:1000:2625',
    '+PERFLINE:350:0:0:0:078:079:078:800:2812',
    '+',
  ]);
  const around = (line: string) => {
    const lines = f.saved().split('\r\n');
    return [-2, -1, 0].map((by) => lines[lines.indexOf(line) + by]);
  };
  assert.deepEqual(around('PERFAC:A320'), ['ILS08:55.2000000:5.4000000:55.2040556:5.4402117', '', 'PERFAC:A320']);
  assert.deepEqual(set('A320', 300, 'cruise', 285), ['-PERFLINE:300:0:0:0:078:079:078:1000:2625', '+PERFLINE:300:0:285:0:078:0:078:1000:2625']);
  assert.deepEqual(set('A320', 250, 'climb', -74), ['-PERFLINE:250:290:290:290:0:0:0:1400:2437', '+PERFLINE:250:0:290:290:074:0:0:1400:2437']);
  assert.throws(() => set('A320', 30, 'descent', -45), EditError, 'the landing speed comes from there');
  // Another type goes below it, and later lines for the setup go below both.
  set('AT76', 30, 'descent', 150);
  assert.deepEqual(around('PERFAC:AT76').slice(1), ['', 'PERFAC:AT76']);
  const now = f.now();
  assert.deepEqual([now.bad, [...now.performance.keys()], now.planes.length], [[], ['A320', 'AT76'], 7]);
  const want = builtIn().get('A320')!.map((r) => ({ ...r, ...{ 30: { descent: 195 }, 250: { climb: -74 }, 300: { cruise: 285 } }[r.level] }));
  assert.deepEqual(now.performance.get('A320'), want);
  for (const type of ['A320', 'AT76']) f.history.run('', (tx) => edit.dropSpeeds(tx, f.doc, type));
  assert.deepEqual(f.doc.toBytes(), example('EDZZ_TWR_26.txt'));
});

test('of two blocks for a type the later one is changed, and a useless one is left alone', () => {
  const [first, second] = ['PERFAC:a320\r\nPERFLINE:30:230:240:200:0:0:0:3000:1500\r\n', 'PERFAC:A320\r\n; mine\r\nPERFLINE:030:220:230:190:0:0:0:3000:1500\r\n'];
  const useless = 'PERFAC:B738\r\nPERFLINE:30:2300:240:200:0:0:0:3000:1500\r\n';
  const f = openScenario(textOf(example('EDZZ_TWR_26.txt')).replace('AIRPORT_ALT', `${first}\r\n${useless}\r\n${second}\r\nAIRPORT_ALT`));
  const set = (type: string, rows = f.now().performance.get(type)!) => change(f, (tx) => edit.setSpeed(tx, f.doc, f.now(), type, rows, 30, 'climb', 225));
  assert.deepEqual(set('A320'), ['-PERFLINE:030:220:230:190:0:0:0:3000:1500', '+PERFLINE:030:225:230:190:0:0:0:3000:1500']);
  assert.equal(f.now().performance.has('B738'), false);
  const lines = set('B738', builtIn().get('B738')!);
  assert.deepEqual([lines.length, lines[1]], [11, '+PERFLINE:030:225:240:210:0:0:0:3500:1500']);
  assert.equal(f.now().performance.get('B738')![0].climb, 225);
  f.history.run('', (tx) => edit.dropSpeeds(tx, f.doc, 'A320'));
  assert.deepEqual([f.now().performance.has('A320'), f.saved().includes('; mine')], [false, true]);
});

test('a scenario is about the airport where things land and stand, also if there is only one flight', () => {
  const only = (callsign: string) => ({ ...file().now(), planes: [file().plane(callsign)] });
  // From EDZH to EDZZ and the other way round.
  assert.deepEqual([airportsIn(only('MUS88')), airportsIn(only('XMP415'))], [['EDZZ', 'EDZH'], ['EDZZ', 'EDZH']]);
  assert.deepEqual(airportsIn(only('FOLLOW1')), []);
});

test('a text file is taken for a scenario by its content', () => {
  assert.equal(isScenario(textOf(example('EDZZ_TWR_26.txt'))), true);
  assert.equal(isScenario('ILS26:55.2:5.4:260\r\n'), true);
  for (const other of ['', 'Read me: PSEUDOPILOT:ALL is a line', 'PSEUDOPILOT: explained', textOf(example('EDZZ.ese')), 'm_Column:C/S:9:1']) assert.equal(isScenario(other), false, other);
});

test('changing a value changes that value and nothing else', () => {
  const f = file();
  const set = (callsign: string, v: Partial<edit.PlaneValues>) => change(f, (tx) => edit.setPlane(tx, f.doc, f.now(), f.plane(callsign), v));
  assert.deepEqual(set('MUS7', { start: 5 }), ['-START:4', '+START:5']);
  assert.deepEqual(set('MUS7', { altitude: 12.4 }), ['-@N:MUS7:1000:1:55.1991438:5.4237061:3:0:1932:0', '+@N:MUS7:1000:1:55.1991438:5.4237061:12:0:1932:0']);
  assert.deepEqual(set('MUS7', { heading: 0, squawk: '2000' }), ['-@N:MUS7:1000:1:55.1991438:5.4237061:12:0:1932:0', '+@N:MUS7:2000:1:55.1991438:5.4237061:12:0:0:0']);
  assert.deepEqual(set('MUS7', { plan: { type: 'a20n', cruise: '36000' } }), [
    '-$FPMUS7:*A:I:B738:420:EDZZ:::34000:EDZF:00:00:0:0::/v/:OSTRA Z10 FERNA',
    '+$FPMUS7:*A:I:A20N:420:EDZZ:::36000:EDZF:00:00:0:0::/v/:OSTRA Z10 FERNA',
  ]);
  assert.deepEqual(set('MUS88', { request: { point: 'zz414', altitude: '4000' } }), ['-REQALT:ZZ415:3000', '+REQALT:ZZ414:4000']);
  assert.deepEqual([set('MUS88', { variation: '5' }), set('MUS88', { variation: '0' })], [['+IASVARIATION:5'], ['-IASVARIATION:5', '+IASVARIATION:0']]);
  assert.deepEqual([f.plane('MUS88').variation, f.saved().includes('INITIALPSEUDOPILOT:EDZZ_P_TWR\r\nIASVARIATION:0\r\n')], [0, true]);
  assert.deepEqual([set('MUS88', { variation: '' }), set('MUS88', { variation: '' })], [['-IASVARIATION:0'], []]);
  assert.deepEqual(set('MUS88', { taxi: '20', pilot: 'EDZZ_APP' }), ['-SIMDATA:MUS88:*:*:25:1:0.010', '-INITIALPSEUDOPILOT:EDZZ_P_TWR', '+SIMDATA:MUS88:*:*:20:1:0.010', '+INITIALPSEUDOPILOT:EDZZ_APP']);
  // Undoing it all brings the file back byte for byte.
  while (f.history.undo());
  assert.deepEqual(f.doc.toBytes(), example('EDZZ_TWR_26.txt'));
});

test('a heading is changed inside of its number, and the other bits of it stay', () => {
  const f = openScenario('@N:MUS1:1000:1:55.2:5.4:3:0:12604194:0');
  const turnTo = (heading: number) => {
    f.history.run('', (tx) => edit.setPlane(tx, f.doc, f.now(), f.plane('MUS1'), { heading }));
    return f.saved().split(':')[8];
  };
  assert.equal(turnTo(f.plane('MUS1').heading), '12604194');
  assert.equal(turnTo(90), '12604418');
  for (const heading of [0, 1, 123, 359, 360]) assert.ok(turnTo(heading) && Math.abs(f.plane('MUS1').heading - (heading % 360)) < 0.36, `${heading}`);
});

test('a new callsign goes into every line that names the aircraft', () => {
  const f = file();
  const lines = change(f, (tx) => edit.setPlane(tx, f.doc, f.now(), f.plane('MUS12A'), { callsign: 'abc1' }));
  assert.deepEqual(lines.filter((l) => l.startsWith('+')).map((l) => l.slice(0, 13)), ['+@N:ABC1:1000', '+$FPABC1:*A:I', '+SIMDATA:ABC1']);
  assert.equal(f.saved().includes('MUS12A'), false);
  for (const callsign of ['MUS7', 'A B', '', 'A:B', 'ÄÖ']) {
    assert.throws(() => f.history.run('', (tx) => edit.setPlane(tx, f.doc, f.now(), f.plane('ABC1'), { callsign })), EditError, callsign);
  }
});

test('lines an aircraft lacks are added in EuroScope’s order', () => {
  const f = file();
  const s = () => f.now();
  change(f, (tx) => edit.setPlane(tx, f.doc, s(), f.plane('FOLLOW1'), { pilot: '', start: 3 }));
  change(f, (tx) => edit.setPlane(tx, f.doc, s(), f.plane('FOLLOW1'), { request: { point: '', altitude: '900' } }));
  change(f, (tx) => edit.setPlane(tx, f.doc, s(), f.plane('FOLLOW1'), { route: routePoints('ZZ261 WESTA/3000') }));
  change(f, (tx) => edit.setPlane(tx, f.doc, s(), f.plane('FOLLOW1'), { plan: { from: 'EDZZ', type: 'c172', rules: 'V' }, taxi: '20', delay: ['2', '3'], pilot: 'EDZZ_GND' }));
  assert.deepEqual(f.saved().split('\r\n').slice(-11), [
    'PSEUDOPILOT:EDZZ_P_GND',
    '@N:FOLLOW1:0000:1:55.1983000:5.4160000:3:0:908:0',
    '$FPFOLLOW1:*A:V:C172:420:EDZZ:::::00:00:0:0:::',
    'SIMDATA:FOLLOW1:*:*:20:1:0.010',
    '$ROUTE:ZZ261 WESTA/3000',
    'START:3',
    'DELAY:2:3',
    'REQALT::900',
    'INITIALPSEUDOPILOT:EDZZ_GND',
    '',
    '',
  ]);
  assert.deepEqual(s().bad, []);
  // Without any points it follows the flight plan, which needs no line.
  assert.deepEqual(change(f, (tx) => edit.setPlane(tx, f.doc, s(), f.plane('FOLLOW1'), { route: [] })), ['-$ROUTE:ZZ261 WESTA/3000']);
  change(f, (tx) => edit.setPlane(tx, f.doc, s(), f.plane('FOLLOW1'), { request: null, pilot: '' }));
  assert.deepEqual([f.plane('FOLLOW1').route, f.plane('FOLLOW1').request], [null, null]);
});

test('the long form of a route keeps its form', () => {
  const f = openScenario('@N:AAA1:1000:1:55.2:5.4:3:0:0:0\n$FPAAA1:*A:I:A320:420:EDZZ:::34000:EDZF:00:00:0:0:::OSTRA\n$ROUTE:AAA1:ZZ261 OSTRA\n');
  const set = (v: Partial<edit.PlaneValues>) => {
    f.history.run('', (tx) => edit.setPlane(tx, f.doc, f.now(), f.now().planes[0], v));
    return f.saved().split('\n')[2];
  };
  assert.deepEqual(f.now().planes[0].route!.map((p) => p.name), ['ZZ261', 'OSTRA']);
  assert.equal(set({ request: { point: 'OSTRA', altitude: '9000' } }), '$ROUTE:AAA1:ZZ261 OSTRA:0:12:17:OSTRA:9000');
  assert.equal(set({ start: 4 }), '$ROUTE:AAA1:ZZ261 OSTRA:4:12:17:OSTRA:9000');
  assert.equal(set({ delay: ['1', '2'], callsign: 'BBB2' }), '$ROUTE:BBB2:ZZ261 OSTRA:4:1:2:OSTRA:9000');
  assert.equal(set({ route: null }), '$ROUTE:BBB2:FP:4:1:2:OSTRA:9000');
  const [p] = f.now().planes;
  assert.deepEqual([p.route, p.start, p.delay, p.request], [null, 4, ['1', '2'], { point: 'OSTRA', altitude: '9000' }]);
  assert.equal(f.saved().split('\n').length, 4);
  // Taken away, it leaves empty fields, and these are no altitude.
  assert.equal(set({ request: null }), '$ROUTE:BBB2:FP:4:1:2::');
  assert.equal(f.now().planes[0].request, null);
});

test('values that EuroScope couldn’t read are refused and nothing changes', () => {
  const f = file();
  const wrong: Partial<edit.PlaneValues>[] = [{ squawk: '789' }, { squawk: '1080' }, { start: 1.5 }, { delay: ['3', '1'] }, { plan: { route: 'A:B' } }, { plan: { cruise: 'FL350' } }, { request: { point: '', altitude: 'x' } }, { altitude: NaN }, { heading: NaN }, { at: { lat: NaN, lon: 5 } }, { at: { lat: 55, lon: 181 } }, { variation: '21' }, { variation: '-5' }];
  for (const v of wrong) assert.throws(() => f.history.run('', (tx) => edit.setPlane(tx, f.doc, f.now(), f.plane('MUS7'), { start: 8, ...v })), EditError, JSON.stringify(v));
  const refused: ((tx: Tx) => void)[] = [
    (tx) => edit.addPlane(tx, f.doc, f.now(), 'NEW1', { lat: NaN, lon: NaN }, 3),
    (tx) => edit.setSpeed(tx, f.doc, f.now(), '', builtIn().get('A320')!, 30, 'climb', 200),
    (tx) => edit.setAirportAltitude(tx, f.doc, f.now(), 'three'),
    (tx) => edit.setNamedRoute(tx, f.doc, f.now(), 'A:B', ['SUDEN']),
    (tx) => edit.setHolding(tx, f.doc, null, { point: '', course: '340', turn: '1' }),
    (tx) => edit.setHolding(tx, f.doc, null, { point: 'SUDEN', course: '361', turn: '1' }),
    (tx) => edit.setController(tx, f.doc, f.now(), null, { callsign: '', frequency: '120.500' }),
    (tx) => edit.setMetar(tx, f.doc, f.now(), 'EDZZ 301150Z\nCAVOK'),
  ];
  for (const run of refused) assert.throws(() => f.history.run('', run), EditError, String(run));
  assert.deepEqual(f.doc.toBytes(), example('EDZZ_TWR_26.txt'));
});

test('deleting an aircraft leaves the others and all comments as they are', () => {
  const f = file();
  change(f, (tx) => edit.deletePlanes(tx, f.doc, [f.plane('MUS7')]));
  // The block with the pseudo pilot above it and the empty line below it.
  const blocks = textOf(example('EDZZ_TWR_26.txt')).split('\r\n\r\n');
  assert.equal(f.saved(), blocks.filter((b) => !b.includes('@N:MUS7:')).join('\r\n\r\n'));
  change(f, (tx) => edit.deletePlanes(tx, f.doc, f.now().planes.slice(0, -1)));
  assert.deepEqual(f.now().planes.map((p) => [p.callsign, p.owner]), [['FOLLOW1', 'EDZZ_P_GND']]);
  assert.ok(f.saved().includes('; Follow-me car'));

  // The second aircraft has no line of its own that says who gets it.
  const two = openScenario('PSEUDOPILOT:A_GND\n@N:AAA1:1000:1:55.2:5.4:3:0:0:0\n\n@N:BBB2:1000:1:55.2:5.4:3:0:0:0\n');
  two.history.run('', (tx) => edit.deletePlanes(tx, two.doc, [two.plane('AAA1')]));
  assert.equal(two.saved(), 'PSEUDOPILOT:A_GND\n\n@N:BBB2:1000:1:55.2:5.4:3:0:0:0\n');
  assert.equal(two.plane('BBB2').owner, 'A_GND');
});

test('a copy stands below the original and differs only in its callsign', () => {
  const f = file();
  const before = f.now();
  f.history.run('', (tx) => edit.copyPlane(tx, f.doc, before, f.plane('MUS7'), 'MUS8'));
  const { planes } = f.now();
  assert.deepEqual(planes.map((p) => p.callsign), ['MUS12A', 'MUS7', 'MUS8', 'XMP415', 'MUS88', 'XMP20K', 'MUS31', 'FOLLOW1']);
  const { id: _, lines, callsign, ...rest } = planes[2];
  const { id: __, lines: ___, callsign: ____, ...original } = planes[1];
  assert.equal(callsign, 'MUS8');
  assert.equal(lines.$FP !== undefined, true);
  assert.deepEqual(rest, original);
  assert.equal(f.saved().split('\r\n\r\n').length, textOf(example('EDZZ_TWR_26.txt')).split('\r\n\r\n').length + 1);
  // An instruction with a time is for one flight only.
  const g = openScenario('@N:AAA1:1000:1:55.2:5.4:3:0:0:0\nSTART:2\nINSTRUCTION:240:Takeoff:0:13');
  g.history.run('', (tx) => edit.copyPlane(tx, g.doc, g.now(), g.plane('AAA1'), 'AAA2'));
  assert.equal(g.saved(), '@N:AAA1:1000:1:55.2:5.4:3:0:0:0\nSTART:2\nINSTRUCTION:240:Takeoff:0:13\n@N:AAA2:1000:1:55.2:5.4:3:0:0:0\nSTART:2');
});

test('the first aircraft of a scenario comes to its end', () => {
  const f = openScenario('AIRPORT_ALT:3\r\n\r\n');
  f.history.run('', (tx) => {
    const id = edit.addPlane(tx, f.doc, f.now(), 'mus1', { lat: 55.2, lon: -5.4 }, 3);
    edit.setPlane(tx, f.doc, f.now(), f.now().planes.find((p) => p.id === id)!, { plan: { from: 'EDZZ' }, heading: 90 });
  });
  assert.equal(f.saved(), 'AIRPORT_ALT:3\r\n\r\nPSEUDOPILOT:ALL\r\n@N:MUS1:1000:1:55.2000000:-5.4000000:3:0:1024:0\r\n$FPMUS1:*A:I::420:EDZZ:::::00:00:0:0:::\r\nSIMDATA:MUS1:*:*:15:1:0.010\r\nDELAY:1:2\r\n\r\n');
  assert.deepEqual(f.now().bad, []);
});

test('another pseudo pilot for one aircraft doesn’t get the next one as well', () => {
  const f = openScenario('PSEUDOPILOT:ALL\n@N:AAA1:1000:1:55.2:5.4:3:0:0:0\n@N:BBB2:1000:1:55.2:5.4:3:0:0:0\n@N:CCC3:1000:1:55.2:5.4:3:0:0:0\n');
  f.history.run('', (tx) => edit.setOwner(tx, f.doc, f.plane('BBB2'), 'a_gnd'));
  assert.deepEqual(f.now().planes.map((p) => p.owner), ['ALL', 'A_GND', 'ALL']);
  f.history.run('', (tx) => edit.setOwner(tx, f.doc, f.plane('CCC3'), 'B_GND'));
  assert.deepEqual(f.now().planes.map((p) => p.owner), ['ALL', 'A_GND', 'B_GND']);
  assert.equal(f.saved().split('\n').filter((l) => l.startsWith('PSEUDOPILOT')).length, 3);
});

test('runways, routes, holdings, controllers and the weather', () => {
  const f = file();
  const s = () => f.now();
  assert.deepEqual(change(f, (tx) => edit.setNamedRoute(tx, f.doc, s(), 'WESTA1W', ['ZZ261', 'ZZ262', 'WESTA'])), ['+ROUTE:WESTA1W:ZZ261 ZZ262 WESTA']);
  assert.deepEqual(change(f, (tx) => edit.setHolding(tx, f.doc, s().holdings[0].line, { point: 'SUDEN', course: '340', turn: '-1' })), ['-HOLDING:SUDEN:350:1', '+HOLDING:SUDEN:340:-1']);
  assert.deepEqual(change(f, (tx) => edit.setController(tx, f.doc, s(), null, { callsign: 'edzz_ctr', frequency: '125.000' })), ['+PSEUDOPILOT:EDZZ_P_TWR', '+CONTROLLER:EDZZ_CTR:125.000']);
  assert.deepEqual(change(f, (tx) => edit.removeSetup(tx, f.doc, s().controllers[2].line)), ['-PSEUDOPILOT:EDZZ_P_TWR', '-CONTROLLER:EDZZ_CTR:125.000']);
  assert.deepEqual(change(f, (tx) => edit.setMetar(tx, f.doc, s(), '')), ['-METAR:EDZZ 301150Z 25012KT 9999 FEW030 09/04 Q1015']);
  assert.throws(() => f.history.run('', (tx) => edit.setController(tx, f.doc, s(), null, { callsign: 'EDZZ_APP', frequency: '120.500' })), EditError);
  assert.throws(() => f.history.run('', (tx) => edit.setController(tx, f.doc, s(), null, { callsign: 'EDZZ_DEL', frequency: '120.5' })), EditError);

  const empty = openScenario('PSEUDOPILOT:ALL\n@N:AAA1:1000:1:55.2:5.4:3:0:0:0\n');
  const dir = (runway: string) => ({ runway, from: { lat: 55.2, lon: 5.4 }, to: { lat: 55.21, lon: 5.44 } });
  empty.history.run('', (tx) => {
    edit.setMetar(tx, empty.doc, empty.now(), 'EDZZ 301150Z');
    edit.addIls(tx, empty.doc, empty.now(), dir('08'));
    edit.setAirportAltitude(tx, empty.doc, empty.now(), '3');
    edit.addIls(tx, empty.doc, empty.now(), dir('26'));
  });
  assert.equal(empty.saved(), 'PSEUDOPILOT:ALL\nAIRPORT_ALT:3\nILS08:55.2000000:5.4000000:55.2100000:5.4400000\nILS26:55.2000000:5.4000000:55.2100000:5.4400000\nMETAR:EDZZ 301150Z\n@N:AAA1:1000:1:55.2:5.4:3:0:0:0\n');
  empty.history.run('', (tx) => ['01', '19'].forEach((r) => edit.addIls(tx, empty.doc, empty.now(), dir(r))));
  assert.throws(() => empty.history.run('', (tx) => edit.addIls(tx, empty.doc, empty.now(), dir('05'))), /4 runways/);
});

test('SIDs and STARs are found in the routes', () => {
  const s = file().now();
  const { procedures } = ese;
  assert.equal(procedures.length, 8);
  const name = (n: number) => sidOf(s.planes[n].route!, procedures)?.name;
  assert.deepEqual([name(0), name(1), name(2)], ['OSTRA1W', 'OSTRA1W', 'WESTA1W']);
  assert.equal(sidOf(routePoints('ZZ261 SUDEN'), procedures), undefined);
  // The same points for two runways: the one in use counts.
  const twins = [{ ...procedure('OSTRA1W'), runway: '26L' }, { ...procedure('OSTRA1W'), runway: '26R' }];
  assert.equal(sidOf(s.planes[0].route!, twins, ['26R'])?.runway, '26R');

  for (const p of s.planes.slice(3, 6)) assert.equal(starOf(p.route!, p.plan!.route, procedures)?.name, 'SUDEN1W', p.callsign);
  // By its points alone, and not by a single one that others share.
  assert.equal(starOf(routePoints('ZZ421 ZZ424 ZZ425 ILS08'), 'HAFEN SUDEN', procedures)?.name, 'SUDEN1E');
  assert.equal(starOf(routePoints('ZZ415 ILS26'), 'HAFEN WESTA', procedures), undefined);
  assert.equal(starOf(routePoints('ZZ415 ILS26'), 'HAFEN SUDEN', procedures)?.name, 'SUDEN1W');
  assert.deepEqual(routeText(tailOf(routePoints('ZZ411 ZZ415 FAF26 ILS26'), procedure('SUDEN1W'))), 'FAF26 ILS26');
});

test('a flight plan route becomes points, along the airways of the .sct', () => {
  assert.deepEqual(expand('OSTRA/N0440F340 Z10 FERNA DCT NOWHERE', isPoint, sct.airways), ['OSTRA', 'MITTA', 'FERNA']);
  assert.deepEqual(expand('FERNA Z10 OSTRA', isPoint, sct.airways), ['FERNA', 'MITTA', 'OSTRA']);
  assert.deepEqual(expand('OSTRA Z99 FERNA', isPoint, sct.airways), ['OSTRA', 'FERNA']);
  assert.deepEqual(expand('', isPoint, sct.airways), []);
  assert.deepEqual(expand('OSTRA SUDEN OSTRA Z10 OSTRA', isPoint, sct.airways), ['OSTRA', 'SUDEN', 'OSTRA'], 'there and back');
});

test('EuroScope’s own tables know the points and airways of the rest of the world', () => {
  const nav = new NavData(
    ';comment\r\nAAA\t10.0\t20.0\t15\r\nBBB\t11.0\t20.0\t15\r\nAAA\t-50.0\t100.0\t15\r\nCCC\t12.0\t20.0\t15',
    'AAA\t10.0\t20.0\t14\tT1\tB\t\t\t\t\tN\tBBB\t11.0\t20.0\t\tY\r\nBBB\t11.0\t20.0\t14\tT1\tB\tAAA\t10.0\t20.0\t\tY\tCCC\t12.0\t20.0\t\tY\r\nXT1\t1\t1\t14\tT11\tB\t\t\t\t\tN\t\t\t\t\tN',
  );
  assert.deepEqual(nav.place('AAA'), { name: 'AAA', lat: 10, lon: 20 });
  assert.deepEqual(nav.place('AAA', { lat: -40, lon: 90 }), { name: 'AAA', lat: -50, lon: 100 });
  assert.equal(nav.place('AA'), undefined);
  assert.deepEqual(expand('AAA T1 CCC', (n) => nav.place(n) !== undefined, nav.airways), ['AAA', 'BBB', 'CCC']);
});

test('another SID or STAR changes the flight plan and keeps the rest of the flight', () => {
  const flight = { plan: 'OSTRA Z10 FERNA', route: routePoints('ZZ261 ZZ264 OSTRA/5000 MITTA FERNA') };
  // Another runway, the same way out.
  const east = withSid(flight, procedure('OSTRA1W'), procedure('OSTRA1E'), isPoint, sct.airways);
  assert.deepEqual([east.plan, routeText(east.route)], ['OSTRA Z10 FERNA', 'ZZ081 OSTRA/5000 MITTA FERNA']);
  // Another way out: the airway doesn't start there, so the flight goes direct to the next point.
  const west = withSid(flight, procedure('OSTRA1W'), procedure('WESTA1W'), isPoint, sct.airways);
  assert.deepEqual([west.plan, routeText(west.route)], ['WESTA DCT FERNA', 'ZZ261 ZZ262 WESTA FERNA']);
  // Nothing there yet but the flight plan.
  const fresh = withSid({ plan: 'OSTRA Z10 FERNA', route: [] }, undefined, procedure('OSTRA1W'), isPoint, sct.airways);
  assert.deepEqual([fresh.plan, routeText(fresh.route)], ['OSTRA Z10 FERNA', 'ZZ261 ZZ264 OSTRA MITTA FERNA']);
  assert.deepEqual(withSid({ plan: '', route: [] }, undefined, procedure('WESTA1W'), isPoint, sct.airways).plan, 'WESTA');
  // A plan that names the SID gets the new name.
  assert.equal(withSid({ ...flight, plan: 'OSTRA1W OSTRA Z10 FERNA' }, procedure('OSTRA1W'), procedure('OSTRA1E'), isPoint, sct.airways).plan, 'OSTRA1E OSTRA Z10 FERNA');
  const star = (plan: string) => planWithStar(plan, procedure('SUDEN1W'), procedure('SUDEN1E'), isPoint);
  assert.deepEqual([star('HAFEN SUDEN SUDEN1W'), star('HAFEN SUDEN'), star('')], ['HAFEN SUDEN SUDEN1E', 'HAFEN SUDEN', 'SUDEN']);
});

test('points of a route are found, also free ones and runways', () => {
  const s = file().now();
  assert.deepEqual(placeOf('[55.5,E005.30.00.000]', s, sct.place), { lat: 55.5, lon: 5.5 });
  assert.equal(placeOf('ILS26', s, sct.place)?.lat, 55.2040556);
  assert.deepEqual(['ILS09', '[95.5,5.5]', '[here]'].map((name) => placeOf(name, s, sct.place)), [undefined, undefined, undefined]);
  // In the air, the heading in the file is the way to the first point.
  for (const p of s.planes.slice(3, 6)) assert.ok(Math.abs(bearing(p, placeOf(p.route![0].name, s, sct.place)!) - p.heading) < 0.5, p.callsign);
});

test('what stands on the ground follows the elevation', () => {
  const f = file();
  const diff = change(f, (tx) => edit.setAirportAltitude(tx, f.doc, f.now(), '487'));
  assert.equal(diff.length, 10);
  assert.ok(diff.includes('+AIRPORT_ALT:487.0'));
  assert.deepEqual(f.now().planes.map((p) => p.altitude), [487, 487, 487, 5000, 5000, 6000, 487]);
  // Mistyped, and then corrected: what flies below it isn't on the ground.
  for (const feet of ['14870', '14780', '3']) change(f, (tx) => edit.setAirportAltitude(tx, f.doc, f.now(), feet));
  assert.equal(f.saved().replace('AIRPORT_ALT:3', ''), textOf(example('EDZZ_TWR_26.txt')).replace('AIRPORT_ALT:3', ''));
  // On the ground before and after, however far below the old elevation.
  change(f, (tx) => edit.setAirportAltitude(tx, f.doc, f.now(), '1487'));
  change(f, (tx) => edit.setPlane(tx, f.doc, f.now(), f.now().planes[0], { altitude: 400 }));
  change(f, (tx) => edit.setAirportAltitude(tx, f.doc, f.now(), '487'));
  assert.deepEqual(f.now().planes.map((p) => p.altitude), [487, 487, 487, 5000, 5000, 6000, 487]);
});

test('an empty scenario has all that EuroScope needs', () => {
  const ends = sct.runways.flatMap((r) => r.ends.map((from, i) => ({ runway: from.name, from, to: r.ends[1 - i] })));
  const f = openScenario(edit.newScenario(ends, 3));
  assert.deepEqual([f.now().bad, f.now().altitude?.feet, f.now().ils.map((i) => i.runway)], [[], 3, ends.map((e) => e.runway)]);
  assert.ok(isScenario(f.saved()));
  assert.ok(f.saved().endsWith('\r\n'));
  const none = openScenario(edit.newScenario([], undefined));
  assert.equal(none.now().altitude, null);
  change(none, (tx) => edit.addPlane(tx, none.doc, none.now(), 'ABC1', { lat: 55.2, lon: 5.4 }, 0));
  assert.deepEqual(checkScenario(none.doc, none.now(), null).map((x) => x.rule), ['elevation']);
  change(none, (tx) => edit.setAirportAltitude(tx, none.doc, none.now(), '120'));
  assert.deepEqual([none.now().altitude?.feet, none.plane('ABC1').altitude], [120, 120]);
  assert.deepEqual(checkScenario(none.doc, none.now(), null), []);
});

test('the example has nothing to complain about, and each mistake is found', () => {
  const f = file();
  assert.deepEqual(checkScenario(f.doc, f.now(), env), []);
  const broken = (from: string | RegExp, to: string) => {
    const g = openScenario(textOf(example('EDZZ_TWR_26.txt')).replace(from, to));
    const found = checkScenario(g.doc, g.now(), env);
    for (const x of found) if (x.fix) g.history.run(x.fix.label, x.fix.run);
    return { rules: found.map((x) => x.rule), texts: found.map((x) => x.text), after: g };
  };
  assert.deepEqual(broken('@N:MUS7:', '@N:MUS12A:').rules, ['callsign', 'owner', 'owner']);
  const owner = broken('$FPMUS7:', '$FPMUS70:');
  assert.deepEqual(owner.rules, ['owner']);
  assert.ok(owner.after.saved().includes('$FPMUS7:'));
  const ils = broken(/ILS26:[^\r]*\r\n/, '');
  // Then the departures go against the only runway that is left.
  assert.deepEqual([ils.rules, ils.texts], [['landing', 'direction', 'direction'], ['26: MUS88, XMP20K, MUS31', 'OSTRA1W is for runway 26: MUS12A, MUS7', 'WESTA1W is for runway 26: XMP415']]);
  assert.deepEqual(ils.after.now().ils.map((i) => i.runway), ['08', '26']);
  assert.deepEqual(broken('$ROUTE:ZZ411 ZZ414', '$ROUTE:ZZ411 OLD12').texts, ['OLD12: MUS88']);
  assert.deepEqual(broken('$ROUTE:ZZ261 ZZ262', '$ROUTE:ZZ262').rules, ['sid']);
  // The SID that XMP415 flies ends at WESTA.
  const leads = broken(':WESTA Z20 HAFEN', ':DCT OSTRA/N0440F340 Z10 FERNA');
  assert.deepEqual([leads.rules, leads.texts], [['leads'], ['XMP415: WESTA1W ends at WESTA, the flight plan begins with OSTRA']]);
  const planned = broken(':WESTA Z20 HAFEN', ':OSTRA1W OSTRA Z10 FERNA');
  assert.deepEqual([planned.rules, planned.texts], [['planned'], ['XMP415: WESTA1W, but the flight plan says OSTRA1W']]);
  assert.deepEqual(broken(':WESTA Z20 HAFEN', ':WESTA1W/26 WESTA Z20 HAFEN').rules, []);
  assert.deepEqual(broken(':WESTA Z20 HAFEN', ':WESTA1W Z20 HAFEN').rules, [], 'the SID without its last point');
  assert.deepEqual(broken(':WESTA Z20 HAFEN', ':NOWHERE1A DCT NOWHERE').rules, [], 'a plan that nobody knows here');
  assert.deepEqual(broken('$ROUTE:ZZ261 ZZ262 WESTA', '$ROUTE:ZZ081 ZZ083 WESTA').rules, [], 'both directions are in the setup');
  assert.deepEqual(broken('55.1985821', '55.1950000').rules, ['rolling']);
  assert.deepEqual(broken('START:6', 'START:0').rules, ['together']);
  const route = broken('ROUTE:NORDA1W:ZZ261 ZZ263', 'ROUTE:NORDA1W:ZZ261 ZZ209');
  assert.deepEqual(route.rules, ['named']);
  assert.deepEqual(route.after.saved(), textOf(example('EDZZ_TWR_26.txt')));
  const frequency = broken('CONTROLLER:EDZZ_GND:121.900', 'CONTROLLER:EDZZ_GND:121.800');
  assert.deepEqual([frequency.rules, frequency.texts], [['frequency'], ['EDZZ_GND: 121.800, now 121.900']]);
  assert.deepEqual(frequency.after.saved(), textOf(example('EDZZ_TWR_26.txt')));
  assert.equal(broken('START:4', 'START:x').after.now().bad.length, 1);
  assert.ok(distance(f.plane('MUS12A'), f.plane('MUS7')) > 100);
});

test('a SID can have the same name for several runways, and a way several names', () => {
  const s = openScenario(textOf(example('EDZZ_TWR_26.txt')).replace(':WESTA Z20 HAFEN', ':WESTA1W WESTA Z20 HAFEN'));
  const own = procedure('WESTA1W');
  const problems = (...more: Partial<typeof own>[]) =>
    sidProblems(s.plane('XMP415'), own, s.now(), { ...env, procedures: [...more.map((x) => ({ ...own, ...x })), ...ese.procedures] }).map((x) => x.text);
  assert.deepEqual(problems({ runway: '08', points: ['ZZ081', 'WESTA'] }), []);
  // The plan has the other name of the same way.
  const other = { ...own, name: 'WESTA9X' };
  assert.deepEqual(sidProblems(s.plane('XMP415'), other, s.now(), env), []);
  assert.deepEqual(sidProblems(s.plane('XMP415'), { ...other, points: ['ZZ261', 'WESTA'] }, s.now(), env).map((x) => x.text), ['WESTA9X, but the flight plan says WESTA1W']);
});
