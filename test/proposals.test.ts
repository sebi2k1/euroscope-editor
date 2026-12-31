import assert from 'node:assert/strict';
import { test } from 'node:test';
import { angleBetween, bearing } from '../src/core/geo/coords.ts';
import { expand } from '../src/core/scenario/flight-plan.ts';
import { builtIn, performanceOf } from '../src/core/scenario/performance.ts';
import type { Procedure } from '../src/core/sector/procedures.ts';
import { airlineOf, servicesAt } from '../src/core/traffic/airlines.ts';
import { FLIGHTS } from '../src/core/traffic/airlines-data.ts';
import { airportOf } from '../src/core/traffic/airports.ts';
import { NavData } from '../src/core/traffic/navdata.ts';
import { propose, type Home, type Known, type Proposal } from '../src/core/traffic/proposals.ts';

/** Realistic flights for a real airport with made-up SIDs, STARs and airways around it. */

const PLACES: Record<string, [lat: number, lon: number]> = {
  NORDA: [50.2, 11.2], HARZA: [51.6, 11.0], HEIDE: [53.0, 10.2],
  OSTRA: [49.5, 12.1], FERNA: [48.9, 14.5], DRAVA: [47.5, 17.5],
  SUDEN: [48.8, 11.0], ALPEN: [47.3, 11.3], LAGUN: [45.6, 11.8],
  WESTA: [49.6, 10.0], RHEIN: [50.0, 8.0], MAASE: [50.9, 6.0], EIFEL: [49.9, 6.5],
  BACHA: [49.3, 11.4],
};
/** Points of each airway, and whether it is open along them and back. */
const AIRWAYS: [name: string, points: string[], there: 'Y' | 'N', back: 'Y' | 'N'][] = [
  ['Z10', ['OSTRA', 'FERNA', 'DRAVA'], 'Y', 'Y'],
  ['Z20', ['WESTA', 'RHEIN', 'MAASE'], 'Y', 'N'],
  ['Z21', ['MAASE', 'EIFEL'], 'Y', 'N'],
  ['Z22', ['EIFEL', 'WESTA'], 'Y', 'N'],
  ['Z30', ['NORDA', 'HARZA', 'HEIDE'], 'Y', 'Y'],
  ['Z40', ['SUDEN', 'ALPEN', 'LAGUN'], 'Y', 'Y'],
];
const row = (name: string) => [name, ...PLACES[name]];
const neighbour = (name: string | undefined, open: 'Y' | 'N') => (name ? [...row(name), 0, open] : ['', '', '', '', '']);
const airwayRows = AIRWAYS.flatMap(([way, points, there, back]) => points.map((p, i) => [...row(p), 14, way, 'H', ...neighbour(points[i - 1], back), ...neighbour(points[i + 1], there)].join('\t')));
/** An airway on another continent has a point with the name of one near the airport. */
airwayRows.push(['BACHA', -34.6, -58.5, 14, 'Z90', 'H', ...neighbour(undefined, 'N'), ...neighbour('HEIDE', 'Y')].join('\t'));
const nav = new NavData(Object.keys(PLACES).map((name) => row(name).join('\t')).join('\r\n'), airwayRows.join('\r\n'));

const EXITS = ['NORDA', 'OSTRA', 'SUDEN', 'WESTA'];
const procedure = (kind: 'SID' | 'STAR', name: string, points: string[], id: number): Procedure => ({ id, kind, airport: 'EDDN', runway: '28', name, points });
const sids = [...EXITS.map((exit, i) => procedure('SID', `${exit}1N`, ['DN281', exit], i)), procedure('SID', 'BACHA1Q', ['DN281', 'BACHA'], 8)];
const stars = EXITS.map((entry, i) => procedure('STAR', `${entry}2V`, [entry, 'DN400'], i));
const at = { ...airportOf('EDDN')!, places: nav.place, nav };
const OUT: Home = { ...at, role: 'departure', procedures: sids };
const IN: Home = { ...at, role: 'arrival', procedures: stars };
const FREE = { callsign: '', type: '', airport: '' };

/** Always the same chance, so that a test that fails does so again. */
function chance(seed = 1): () => number {
  let last = seed;
  return () => (last = (last * 48271) % 2147483647) / 2147483647;
}

/** One after the other, as if all of them were added. */
function several(n: number, home: Home, wishes = FREE, chosen?: Procedure): Proposal[] {
  const random = chance();
  const known: Known[] = [];
  return Array.from({ length: n }, () => {
    const proposal = propose(wishes, chosen, home, known, random)!;
    known.push({ callsign: proposal.callsign, airport: proposal.airport.code });
    return proposal;
  });
}
const only = (home: Home, wishes: Partial<typeof FREE>, chosen?: Procedure) => several(1, home, { ...FREE, ...wishes }, chosen)[0];
const flown = ({ plan }: Proposal) => expand(plan, (name) => name in PLACES, nav.airways);

test('a flight goes over the SID or STAR on its way, and from there over the airways', () => {
  const ways = (home: Home, codes: string[]) => codes.map((airport) => [airport, only(home, { airport }).plan]);
  assert.deepEqual(ways(OUT, ['EHAM', 'EDDH', 'LIRN', 'LTAI']), [
    ['EHAM', 'WESTA Z20 MAASE'],
    ['EDDH', 'NORDA Z30 HEIDE'],
    ['LIRN', 'SUDEN Z40 LAGUN'],
    ['LTAI', 'OSTRA Z10 DRAVA'],
  ]);
  assert.deepEqual(ways(IN, ['EHAM', 'EDDH', 'LIRN', 'LTAI']), [
    ['EHAM', 'MAASE Z21 EIFEL Z22 WESTA WESTA2V'],
    ['EDDH', 'HEIDE Z30 NORDA NORDA2V'],
    ['LIRN', 'LAGUN Z40 SUDEN SUDEN2V'],
    ['LTAI', 'DRAVA Z10 OSTRA OSTRA2V'],
  ]);
});

test('whoever is on a chosen SID or STAR flies in its direction, in fitting levels', () => {
  for (const home of [OUT, IN]) {
    for (const chosen of home.procedures.slice(0, 4)) {
      const gate = chosen.points[home === OUT ? 1 : 0];
      const [lat, lon] = PLACES[gate];
      for (const p of several(40, home, FREE, chosen)) {
        const name = `${chosen.name}: ${p.airport.code} ${p.airport.city}`;
        assert.equal(p.procedure, chosen);
        assert.ok(angleBetween(bearing(at, p.airport), bearing(at, { lat, lon })) < 65, name);
        assert.deepEqual(p.points, home === OUT ? flown(p).slice(1) : [], name);
        const course = home === OUT ? bearing(at, p.airport) : bearing(p.airport, at);
        // On a long way north or south, the shortest one begins in another direction than the straight line on the map.
        if (Math.abs(course - 180) > 25 && Math.abs(course - 180) < 155) assert.equal((p.cruise / 1000) % 2, course < 180 ? 1 : 0, `${name} at ${p.cruise}`);
      }
    }
  }
});

test('many flights at once have their own callsigns, and take the usual SIDs', () => {
  const all = several(150, OUT);
  assert.equal(new Set(all.map((p) => p.callsign)).size, 150);
  const pairs = all.slice(0, 60).map((p) => `${airlineOf(p.callsign)!.code} ${p.airport.code}`);
  assert.equal(new Set(pairs).size, 60, 'nobody flies to the same place twice while there are others');
  assert.deepEqual([...new Set(all.map((p) => p.procedure!.name))].sort(), sids.slice(0, 4).map((p) => p.name).sort());

  const next = (known: Known[]) => propose({ ...FREE, callsign: 'KLM' }, undefined, OUT, known, () => 0.5)!.callsign;
  assert.notEqual(next([{ callsign: next([]), airport: '' }]), next([]), 'also if chance picks the same one again');
});

test('what is asked for is kept, and the rest fits to it', () => {
  const klm = only(OUT, { callsign: 'KLM' });
  assert.match(klm.callsign, /^KLM\d\d[A-Z]$/);
  assert.deepEqual([klm.airport.city, klm.procedure!.name], ['Amsterdam', 'WESTA1N']);
  assert.equal(only(OUT, { callsign: 'KLM1234' }).callsign, 'KLM1234');
  const munich = { ...OUT, ...airportOf('EDDM')!, procedures: [] };
  const lengths = (callsign: string) => new Set(several(20, munich, { ...FREE, callsign }).map((p) => (p.airport.lon < -50 ? 'long' : 'short')));
  assert.deepEqual([[...lengths('DLH410')], [...lengths('DLH4KC')]], [['long'], ['short']], 'by the look of the callsign');
  assert.match(only(munich, { callsign: 'DLH4' }).callsign, /^DLH4\d\d$/, 'the code of long flights isn’t a callsign yet');
  const far = only(OUT, { type: 'A388', airport: 'WSSS' });
  assert.deepEqual([far.type, far.airport.city, far.procedure!.name], ['A388', 'Singapore', 'OSTRA1N']);
  assert.match(only(OUT, { type: 'PA28' }).callsign, /^D[CI][A-Z]{3}$/, 'no airline has such a small aircraft');
  // Someone who never comes here, a type that nobody here flies, and an airport that only the files know.
  const own = only({ ...OUT, places: (name, near) => (name === 'EDZZ' ? { lat: 55.2, lon: 5.4 } : nav.place(name, near)) }, { callsign: 'GAF', type: 'C130', airport: 'EDZZ' });
  assert.match(own.callsign, /^GAF\d/);
  assert.deepEqual([own.type, own.airport.code, own.procedure!.name], ['C130', 'EDZZ', 'NORDA1N']);
  assert.equal(propose({ ...FREE, airport: 'ZZZZ' }, undefined, OUT, []), undefined);
  const unusual = only(OUT, { airport: 'EDDH' }, sids[4]);
  assert.deepEqual([unusual.procedure, unusual.plan], [sids[4], 'BACHA DCT HARZA'], 'also one of the unusual SIDs, and from the point that is near');
  const levels = ['A320', 'TBM9', 'AT72', 'PA28'].map((type) => several(20, OUT, { ...FREE, type, airport: 'LEMD' }).map((p) => p.cruise));
  assert.deepEqual(levels.map((all) => Math.max(...all)), [38000, 34000, 20000, 10000], 'nobody flies higher than the type can');
});

test('the tables know every airline, airport and type that they name', () => {
  for (const code of Object.keys(FLIGHTS)) {
    assert.ok(airportOf(code));
    for (const { airline, airport, flightsPerDay } of servicesAt(code)) {
      assert.ok(airline && airport && flightsPerDay > 0, `${code}: ${airline?.code} ${airport?.code}`);
      for (const type of [...airline.types, ...airline.longTypes]) assert.ok(type === 'A320' || performanceOf(type, [builtIn()], false).like !== 'A320', `${airline.code}: the speeds of a ${type} are known`);
    }
  }
});
