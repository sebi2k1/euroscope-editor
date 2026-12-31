import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bearing, distance, towards } from '../src/core/geo/coords.ts';
import { pathLength } from '../src/core/geo/path.ts';
import { isOnGround, routePoints, routeText, type Plane, type RoutePoint } from '../src/core/scenario/scenario.ts';
import { hasLanded, roleOf } from '../src/core/scenario/role.ts';
import { wayIn } from '../src/core/scenario/way.ts';
import { arrivalRoutes, wholeRoute } from '../src/core/traffic/arrival-routes.ts';
import { requestOut, similarDeparture } from '../src/core/traffic/departures.ts';
import { descentAltitude, descentFrom, enter as enterWay, type Usual } from '../src/core/traffic/descent.ts';
import { nextCallsign, nextStart } from '../src/core/traffic/next.ts';
import { example, openEse, openScenario, openSct } from './helpers.ts';

const s = openScenario(example('EDZZ_TWR_26.txt')).now();
const sct = openSct(example('EDZZ.sct')).model;
const ese = openEse(example('EDZZ.ese')).model;
const stars = ese.procedures.filter((p) => p.kind === 'STAR');
const sids = ese.procedures.filter((p) => p.kind === 'SID');
const plane = (callsign: string): Plane => s.planes.find((p) => p.callsign === callsign)!;
const end = (runway: string) => sct.runways.flatMap((r) => r.ends).find((e) => e.name === runway)!;
const isPoint = (name: string) => sct.place(name) !== undefined;
const point = (name: string): RoutePoint => ({ name, altitude: '' });
const waysTo = (...runways: string[]) => arrivalRoutes(s, { home: 'EDZZ', stars, runways, isPoint });
const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by, `${a} instead of ${b}`);

test('what an aircraft does follows from its flight plan and its place', () => {
  assert.deepEqual(s.planes.map((p) => roleOf(p, s, 'EDZZ')), ['departure', 'departure', 'departure', 'arrival', 'arrival', 'arrival', 'vehicle']);
  const like = (change: Partial<Plane>) => roleOf({ ...plane('MUS88'), ...change }, s, 'EDZZ');
  assert.equal(like({ altitude: 3 }), 'arrival', 'it has landed');
  const plan = { ...plane('MUS88').plan!, from: 'EDZZ' };
  assert.equal(like({ plan }), 'arrival', 'in the circuit, to land');
  assert.equal(like({ plan, route: null }), 'other', 'in the circuit, without a landing');
  assert.equal(like({ plan, route: null, altitude: 3 }), 'departure', 'about to fly a circuit');
  assert.equal(like({ plan, altitude: 3 }), 'departure', 'also with the landing at its end');
  assert.equal(like({ plan, altitude: 3, route: routePoints('ILS26') }), 'arrival', 'back from it');
  assert.equal(like({ plan: { ...plan, from: 'EDZF', to: 'EDZH' } }), 'other', 'passes by');
  assert.equal(like({ plan: null, altitude: 3 }), 'other');
  // Some scenarios give the squawk of vehicles to flights.
  assert.deepEqual([like({ squawk: '0000' }), like({ squawk: '0000', plan: null }), like({ squawk: '0000', plan: { ...plan, from: '', to: '' } })], ['arrival', 'vehicle', 'vehicle']);
  const landed = (change: Partial<Plane>) => hasLanded({ ...plane('MUS88'), ...change }, s);
  assert.deepEqual([landed({}), landed({ route: routePoints('ILS26') }), landed({ altitude: 3, route: routePoints('ILS26') }), landed({ altitude: 3, route: null })], [false, false, true, true]);
  assert.equal(landed({ altitude: 3 }), false, 'it hasn’t left the airport that it comes from');
});

test('new flights get the next free callsign and the usual time after the last one', () => {
  const next = (like: string) => nextCallsign(like, s.planes.map((p) => p.callsign));
  assert.deepEqual(['MUS12A', 'MUS7', 'XMP20K', 'XYZ09', 'DEABC', 'DEAZZ', 'X'].map(next), ['MUS13A', 'MUS8', 'XMP21K', 'XYZ10', 'DEABD', 'DEBAA', 'Y']);
  assert.equal(next('MUS87'), 'MUS89', 'MUS88 is taken');
  const starts = (...minutes: number[]) => minutes.map((start) => ({ ...plane('MUS88'), start }));
  assert.deepEqual([[], [4], [0, 6, 9], [9, 0, 3, 6], [2, 2, 2]].map((m) => nextStart(starts(...m))), [0, 7, 15, 12, 5]);
});

test('a new departure is like one with the same SID, or at least to the same point', () => {
  const departures = s.planes.filter((p) => roleOf(p, s, 'EDZZ') === 'departure');
  const like = (name: string) => similarDeparture(departures, sids.find((p) => p.name === name), sids)?.callsign;
  assert.deepEqual([like('OSTRA1W'), like('WESTA1W')], ['MUS7', 'XMP415']);
  assert.ok(like('NORDA1W'), 'any other one is better than none');
  assert.equal(similarDeparture([], undefined, sids), undefined);
});

test('ways in: the ones in use first, then the other STARs, then a final to each runway', () => {
  const ways = waysTo('26', '08');
  assert.deepEqual(
    ways.map((w) => [w.star?.name, w.runway, routeText(w.route), w.flights.length]),
    [
      ['SUDEN1W', '26', 'SUDEN ZZ410 ZZ411 ZZ414 ZZ415 ILS26', 2],
      ['SUDEN1W', '26', 'SUDEN ZZ410 ZZ411 ZZ412 ZZ413 ZZ414 ZZ415 ILS26', 1],
      ['SUDEN1E', '08', 'SUDEN ZZ420 ZZ421 ZZ422 ZZ423 ZZ424 ZZ425 ILS08', 0],
      [undefined, '26', 'ILS26', 0],
      [undefined, '08', 'ILS08', 0],
    ],
  );
  const none = arrivalRoutes({ ...s, planes: [] }, { home: 'EDZZ', stars, runways: ['08', '26'], isPoint });
  assert.deepEqual(none.map((w) => [w.star?.name, w.runway]), [['SUDEN1W', '26'], ['SUDEN1E', '08'], [undefined, '26'], [undefined, '08']], 'in the order of the setup');
});

test('an arrival joins its way, and what lies behind it is left out', () => {
  const [short] = waysTo('26');
  const way = wayIn(short.route, s, sct.place, end('26'), short.flights);
  assert.equal(way.pts.length, short.route.length, 'all points are known');
  const p = plane('MUS88');
  const entry = enterWay(p, way, false)!;
  assert.equal(short.route[entry.first].name, 'ZZ411');
  near(entry.heading, bearing(p, sct.place('ZZ411')!), 0.1);
  near(entry.metres, distance(p, way.pts[2]) + pathLength(way.pts.slice(2)), 1);
  // From beside the way: straight to the next point, or first onto the line.
  const aside = towards(p, entry.heading + 90, 3000);
  const [free, on] = [enterWay(aside, way, false)!, enterWay(aside, way, true)!];
  assert.equal(short.route[free.first].name, 'ZZ411');
  near(distance(free, aside), 0, 0.1);
  near(distance(on, aside), 3000, 60);
  // A point that is all but reached is passed.
  const late = enterWay(towards(way.pts[2], entry.heading + 180, 100), way, true)!;
  assert.equal(short.route[late.first].name, 'ZZ414');
});

test('points that the map doesn’t know stay in the route until one after them is behind', () => {
  const [short] = waysTo('26');
  const at = (name: string) => short.route.findIndex((r) => r.name === name);
  const old = { name: 'OLD12', altitude: '7000' };
  const enter = (route: RoutePoint[], before: string) => {
    const way = wayIn(route, s, sct.place, end('26'));
    const n = way.of.findIndex((i) => route[i].name === before);
    // Two kilometres before it, or west of the first one, where these arrivals come from.
    const back = way.pts[n - 1] ? bearing(way.pts[n], way.pts[n - 1]) : 270;
    return routeText(route.slice(enterWay(towards(way.pts[n], back, 2000), way, false)!.first));
  };
  assert.equal(enter([old, ...short.route.slice(at('ZZ411'))], 'ZZ411'), 'OLD12/7000 ZZ411 ZZ414 ZZ415 ILS26');
  assert.equal(enter([old, ...short.route.slice(at('ZZ411'))], 'ZZ414'), 'ZZ414 ZZ415 ILS26');
  assert.equal(enter([...short.route.slice(0, at('ZZ415')), old, ...short.route.slice(at('ZZ415'))], 'ZZ415'), 'OLD12/7000 ZZ415 ILS26');
  // One that it had passed before it is moved doesn't come back, unless it is moved behind the point after it.
  const own = at('ZZ414') + 1;
  const route = [...short.route.slice(0, own - 1), old, ...short.route.slice(own - 1)];
  const way = wayIn(route, s, sct.place, end('26'));
  const moved = (from: string, to: string, own: number) => {
    const [a, b] = [from, to].map((name) => sct.place(name)!);
    return routeText(route.slice(enterWay(towards(b, bearing(b, a), 2000), way, false, own)!.first));
  };
  assert.equal(moved('ZZ411', 'ZZ414', own), 'ZZ414 ZZ415 ILS26');
  assert.equal(moved('ZZ411', 'ZZ414', own - 1), 'OLD12/7000 ZZ414 ZZ415 ILS26');
  assert.equal(moved('ZZ410', 'ZZ411', own), 'ZZ411 OLD12/7000 ZZ414 ZZ415 ILS26');
  // Nothing but the landing is known: a final of 25 miles.
  assert.equal(enter([old, point('ILS26')], 'ILS26'), 'OLD12/7000 ILS26');
});

test('a final begins 25 miles out, or where the first of its flights does', () => {
  const route = [{ name: 'ILS26', altitude: '' }];
  const way = wayIn(route, s, sct.place, end('26'));
  assert.deepEqual(way.of, [0, 0]);
  near(distance(way.pts[0], end('26')) / 1852, 25, 0.1);
  near(bearing(way.pts[0], end('26')), bearing(end('26'), end('08')), 0.5);
  const far = towards(way.pts[0], 80, 20_000);
  assert.deepEqual(wayIn([{ name: 'ZZ415', altitude: '' }, ...route], s, sct.place, end('26'), [far]).pts[0], { lat: far.lat, lon: far.lon });
  assert.deepEqual(wayIn([{ name: 'NOWHERE', altitude: '' }], s, sct.place, end('26')), { pts: [], of: [] });
  assert.equal(enterWay(far, { pts: [], of: [] }, true), undefined);
});

test('altitudes follow a descent of 3 degrees, rounded down, but never to the ground', () => {
  assert.deepEqual([0, 5, 9, 10, 20, 40].map((nm) => descentAltitude(nm * 1852, 3)), [300, 1500, 2800, 3000, 6000, 12000]);
  assert.deepEqual([0, 1000, 1852, 9260].map((metres) => descentAltitude(metres, 1487)), [1700, 1700, 1800, 3000]);
  assert.equal(descentAltitude(1000, 5431), 5700);
  for (const feet of [-11, 0, 3, 465, 1487, 1500]) assert.equal(isOnGround({ ...plane('MUS88'), altitude: descentAltitude(0, feet) }, { ...s, altitude: { line: 0, feet } }), false, `${feet}`);
});

/** Puts a flight like `usual` on the way of MUS31, a part of the way before one of its points. */
function start(before: string, usual: Partial<Usual> | undefined, from = 0.5) {
  const p = plane('MUS31');
  const { route } = wholeRoute(p, stars);
  const way = wayIn(route, s, sct.place, end('26'));
  const n = route.findIndex((r) => r.name === before);
  const [a, b] = [way.pts[n - 1], way.pts[n]];
  const entry = enterWay({ lat: b.lat + (a.lat - b.lat) * from, lon: b.lon + (a.lon - b.lon) * from }, way, true)!;
  assert.equal(route[entry.first].name, before);
  const { altitude, request } = descentFrom(entry, route, way, 3, usual && { altitude: p.altitude, request: p.request, route: p.route, ...usual });
  const glide = (metres: number) => descentAltitude(metres, 3);
  return { altitude, request, glide: glide(entry.metres), last: glide(pathLength(way.pts.slice(-2))) };
}

test('an arrival is as high as usual, but not above a descent of 3 degrees', () => {
  assert.deepEqual([start('ZZ412', {}).altitude, start('ZZ412', { altitude: 40_000 }).altitude], [6000, start('ZZ412', {}).glide]);
  assert.equal(start('ZZ412', undefined).altitude, start('ZZ412', {}).glide, 'without another flight to go by');
  // What it is to reach ahead keeps it higher. On the final nothing does.
  const [ahead, final] = [start('ZZ415', { request: { point: 'ZZ415', altitude: '5500' } }), start('ILS26', { request: { point: 'ZZ415', altitude: '5500' } }, 0.3)];
  assert.ok(ahead.glide < 5500 && final.glide < 1500);
  assert.deepEqual([ahead.altitude, final.altitude], [5500, final.glide]);
  assert.equal(start('ZZ415', { request: { point: '', altitude: '5500' } }).altitude, 5500);
  assert.equal(start('ILS26', { request: { point: '', altitude: '5500' } }, 0.3).altitude, final.glide);
});

test('a requested altitude goes along as far as it makes sense', () => {
  const request = (point: string, altitude: string) => ({ point, altitude });
  const { last } = start('ILS26', {});
  assert.deepEqual(start('ZZ412', {}).request, request('ZZ415', '3000'), 'its point lies ahead');
  assert.equal(start('ZZ412', { request: null }).request, null, 'none stays none');
  assert.deepEqual(start('ZZ412', { request: request('', '4000') }).request, request('', '4000'));
  assert.deepEqual(start('ZZ413', { request: request('NOWHERE', '4000') }).request, request('NOWHERE', '4000'), 'this says nothing');
  // It has passed the point, so the last one takes over, but not higher than it can land from.
  assert.deepEqual(start('ZZ413', { request: request('ZZ411', '5000') }).request, request('ZZ415', String(last)));
  assert.deepEqual(start('ZZ413', { request: request('ZZ411', '1200') }).request, request('ZZ415', '1200'));
  assert.deepEqual(start('ZZ413', undefined).request, request('ZZ415', String(last)), 'made up, without another flight to go by');
  // On the final it only goes down.
  assert.deepEqual([start('ILS26', {}, 0.3).request, start('ILS26', { request: request('', '3000') }, 0.3).request, start('ILS26', undefined).request], [null, null, null]);
  assert.deepEqual(start('ILS26', { request: request('ZZ415', '800') }, 0.9).request, request('', '800'));
});

test('a departure with another SID keeps its requested altitude, but not a point that it no longer flies to', () => {
  const sid = (name: string) => sids.find((p) => p.name === name)!;
  const out = (name: string, point: string, old = 'OSTRA1W') => {
    const p = { ...plane('MUS7'), request: { point, altitude: '5000' } };
    return requestOut(p, [...routePoints(sid(name).points.join(' ')), ...routePoints('FERNA')], sid(old), sid(name))!.point;
  };
  assert.deepEqual([out('WESTA1W', ''), out('WESTA1W', 'ZZ261'), out('WESTA1W', 'FERNA'), out('WESTA1W', 'NOWHERE')], ['', 'ZZ261', 'FERNA', 'NOWHERE']);
  assert.deepEqual([out('WESTA1W', 'OSTRA'), out('WESTA1W', 'ZZ264'), out('OSTRA1E', 'OSTRA')], ['WESTA', '', 'OSTRA']);
  assert.equal(requestOut({ ...plane('MUS7'), request: null }, [], sid('OSTRA1W'), sid('WESTA1W')), null);
});

