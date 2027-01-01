import assert from 'node:assert/strict';
import { test } from 'node:test';
import { angleBetween, bearing } from '../src/core/geo/coords.ts';
import { parseFleet } from '../src/core/plugins/aircraft.ts';
import { parseStands, standAt } from '../src/core/plugins/stands.ts';
import { expand } from '../src/core/scenario/flight-plan.ts';
import { builtIn, performanceOf } from '../src/core/scenario/performance.ts';
import type { Procedure } from '../src/core/sector/procedures.ts';
import { airlineOf, servicesAt } from '../src/core/traffic/airlines.ts';
import { FLIGHTS } from '../src/core/traffic/airlines-data.ts';
import { airportOf } from '../src/core/traffic/airports.ts';
import { NavData } from '../src/core/traffic/navdata.ts';
import { propose, type Home, type Known, type Proposal } from '../src/core/traffic/proposals.ts';
import { fitOf } from '../src/core/traffic/stand-users.ts';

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
    const proposal = propose(wishes, chosen, home, known, [], random)!;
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

  const next = (known: Known[]) => propose({ ...FREE, callsign: 'KLM' }, undefined, OUT, known, [], () => 0.5)!.callsign;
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

/** Roughly what the plugin has about the types, by kind. */
const KINDS = {
  propellers: ['AT73 AT76 DH8D', { Description: 'L2T', WTC: 'M', Wingspan: 27.5, Length: 27, Height: 7.7, MTOW: 23000, Use: 'A' }],
  regional: ['CRJ9 E170 E190 E195 E75L', { Description: 'L2J', WTC: 'M', Wingspan: 28.7, Length: 36, Height: 10.5, MTOW: 50000, Use: 'A' }],
  usual: ['A20N A21N A318 A319 A320 A321 B38M B39M B734 B738 B739 BCS1 BCS3 E295', { Description: 'L2J', WTC: 'M', Wingspan: 35.8, Length: 39, Height: 12, MTOW: 79000, Use: 'A' }],
  middle: ['A306 B752 B763', { Description: 'L2J', WTC: 'H', Wingspan: 47.6, Length: 54, Height: 16, MTOW: 170000, Use: 'A' }],
  wide: ['A332 A333 A339 A359 A35K B744 B772 B77L B77W B788 B789 B78X', { Description: 'L2J', WTC: 'H', Wingspan: 64, Length: 67, Height: 17, MTOW: 270000, Use: 'A' }],
  super: ['A388', { Description: 'L4J', WTC: 'J', Wingspan: 79.8, Length: 73, Height: 24, MTOW: 570000, Use: 'A' }],
  light: ['C25A C25B C510 E50P', { Description: 'L2J', WTC: 'L', Wingspan: 14, Length: 13, Height: 4.3, MTOW: 5500, Use: 'B' }],
  business: ['C56X C680 C68A CL35 CL60 E55P GLEX GLF6', { Description: 'L2J', WTC: 'M', Wingspan: 21, Length: 21, Height: 6, MTOW: 20000, Use: 'B' }],
} as const;
const kindOf = ({ type }: Proposal) => Object.entries(KINDS).find(([, [types]]) => types.split(' ').includes(type))![0];
const fleet = parseFleet(JSON.stringify(Object.values(KINDS).flatMap(([types, facts]) => types.split(' ').map((ICAO) => ({ ICAO, ...facts })))), 'DCC\tC\r\nDLH\tCiv\r\nGAF\tMil\r\n');
/** The airport with a stand that has these lines. */
function withStand(code: string, ...lines: string[]): Home {
  const [stand] = parseStands(['GROUP:BLUE:KLM,AFR:', 'GROUP:HOME:DLH:LHX', `STAND:${code}:12:N050.00.00.000:E010.00.00.000:20`, ...lines].join('\r\n'));
  return { ...OUT, ...airportOf(code)!, procedures: [], stand, fleet };
}

test('a new flight suits its stand', () => {
  const isCargo = ({ callsign }: Proposal) => /^(ABR|BCS|BOX|CKS|DHK|MNB|SWT|UPS)/.test(callsign);
  const isOf = (...kinds: string[]) => (p: Proposal) => kinds.includes(kindOf(p));
  const isAt = (airports: RegExp) => ({ airport }: Proposal) => airports.test(airport.code);
  const SCHENGEN = /^(B[GI]|E[BDEFHKLNPSTVY]|GC|L[BDEFGHIJKMOPRSZ])/;
  const stands: [code: string, lines: string[], suits: (p: Proposal) => boolean][] = [
    ['EDDM', ['USE:C'], isCargo],
    ['EDDP', ['USE:A'], (p) => !isCargo(p) && !isOf('light', 'business')(p)],
    ['EDDM', ['USE:B'], isOf('light', 'business')],
    ['EDDM', ['CODE:C'], isOf('propellers', 'regional', 'usual', 'light', 'business')],
    ['EDDM', ['CODE:D:E'], isOf('middle', 'wide')],
    ['EDDM', ['WINGSPAN:34,3'], isOf('propellers', 'regional', 'light', 'business')],
    ['EDDM', ['LENGTH:70:80'], isOf('super')],
    ['EDDM', ['HEIGHT:5'], isOf('light')],
    ['EDDM', ['MTOW:10000'], isOf('light')],
    ['EDDM', ['WTC:H,J'], isOf('middle', 'wide', 'super')],
    ['EDDM', ['NOTWTC:LMH'], isOf('super')],
    ['EDDM', ['ENGINETYPE:T'], isOf('propellers')],
    ['EDDM', ['NOTENGINETYPE:P,T', 'CODE:B', 'NOTWTC:L'], isOf('business')],
    ['EDDM', ['ATYP:A3*,E19', 'NOTATYP:A388,A359'], ({ type }) => type.startsWith('A3') && !['A388', 'A359'].includes(type)],
    ['EDDM', ['CALLSIGN:GROUP_BLUE'], ({ callsign }) => /^(KLM|AFR)/.test(callsign)],
    ['EDDM', ['NOTCALLSIGN:CFG, GROUP_HOME'], ({ callsign }) => !/^(CFG|DLH|LHX)/.test(callsign)],
    ['EDDM', ['SCHENGEN'], isAt(SCHENGEN)],
    ['EDDM', ['NON-SCHENGEN'], (p) => !isAt(SCHENGEN)(p)],
    ['EDDM', ['ADEP:EG', 'ADEP:EI'], isAt(/^E[GI]/)],
    ['EDDM', ['NOTADEP:E,L'], isAt(/^[^EL]/)],
    ['EDDM', ['USE:C', 'CODE:E:F', 'COPY', 'USE:A', 'CALLSIGN:QTR'], (p) => isOf('wide', 'super')(p) && (isCargo(p) || p.callsign.startsWith('QTR'))],
    ['EDDM', ['LENGTH:70:80', 'STAND:EDDM:12:N050.00.00.000:E010.00.00.000:20', 'HEIGHT:5'], isOf('super', 'light')],
  ];
  for (const [code, lines, suits] of stands) {
    for (const p of several(15, withStand(code, ...lines))) {
      assert.ok(suits(p), `${lines.join(' ')}: ${p.callsign} ${p.type} ${p.airport.code}`);
      assert.equal(p.fit?.misfit, 0);
    }
  }
});

test('a stand goes to the airlines that it names, until they have no other flight', () => {
  const isBusiness = (p: Proposal) => ['light', 'business'].includes(kindOf(p));
  const [first, ...others] = several(6, withStand('EDDN', 'CALLSIGN:KLM', 'CODE:C', 'COPY', 'USE:B'));
  assert.match(first.callsign, /^KLM/);
  assert.ok(others.every(isBusiness), 'KLM only flies to Amsterdam from there');
  assert.ok(several(3, withStand('EDDN', 'CALLSIGN:KLM')).every((p) => p.callsign.startsWith('KLM')), 'nobody else may stand there');
  assert.match(several(1, withStand('EDDN', 'CODE:C', 'COPY', 'CALLSIGN:KLM'))[0].callsign, /^KLM/, 'all may, but KLM comes first');

  const other = propose(FREE, undefined, withStand('EDDN', 'CALLSIGN:KLM', 'CODE:C'), [], [{ callsign: first.callsign, airport: 'EHAM' }])!;
  assert.deepEqual([other.callsign.startsWith('KLM'), other.fit!.limits.map((l) => l.isMet)], [false, [false, true]], 'another one was asked for');
  const large = propose({ ...FREE, type: 'A388' }, undefined, withStand('EDDN', 'USE:A', 'CODE:C'), [])!;
  assert.deepEqual([large.type, large.fit!.limits.map((l) => l.isMet)], ['A388', [true, false]], 'this type was asked for');
  assert.equal(propose({ ...FREE, callsign: 'GAF' }, undefined, withStand('EDDN', 'USE:T'), [])!.fit!.misfit, 0, 'the air force was asked for');
  assert.ok(several(5, withStand('EDDM', 'USE:H', 'CODE:B')).every((p) => isBusiness(p) && p.fit!.misfit > 0), 'if nobody fits, the size still counts');
  const strange = { ...withStand('EDDM', 'USE:H', 'CODE:A'), fleet: parseFleet('[{"ICAO": broken', '') };
  assert.equal(propose(FREE, undefined, strange, [])!.fit!.misfit, 0, 'what nobody knows doesn’t count');
  assert.equal(fitOf(withStand('EDDM', 'USE:B').stand!, { callsign: 'DCCAB', type: 'C56X', airport: 'EDDF' }, fleet).misfit, 0, 'a registration isn’t the callsign of an airline');
});

test('the stand of an aircraft is the one at its place, in its direction and with the name of its line', () => {
  const stands = parseStands(`
STAND:EDZZ:1:N050.00.00.000:E010.00.00.000:30 // One circle for two directions
HEADING:90
STAND:EDZZ:2:N050.00.00.000:E010.00.00.000:30
HEADING:270:45
STAND:EDZZ:13
COORD:N050.00.10.000:E010.01.00.000
COORD:N050.00.10.000:E010.02.00.000
COORD:N049.59.50.000:E010.02.00.000
COORD:N049.59.50.000:E010.01.00.000
STAND:EDZZ:13A
COORD:N050.00.10.000:E010.01.30.000
COORD:N049.59.50.000:E010.02.00.000
COORD:N049.59.50.000:E010.01.00.000
STAND:EDZZ:14:N050.00.00.000:E010.03.00.000:
COORD:N050.00.10.000:E010.02.30.000
COORD:N050.00.10.000:E010.03.30.000
COORD:N049.59.50.000:E010.03.00.000
STAND:EDZZ:BROKEN:N050.00.00.000:E010.04.00.000:30CODE:E
`);
  const nameAt = (lon: number, heading: number, line: string) => standAt(stands, { lat: 50, lon }, heading, line)?.name;
  assert.deepEqual([nameAt(10.0002, 75, 'G2'), nameAt(10.0002, 310, 'G1'), nameAt(10.0002, 180, 'G1'), nameAt(10.0006, 90, 'G1')], ['1', '2', undefined, undefined]);
  assert.deepEqual([nameAt(10.025, 0, 'G13'), nameAt(10.025, 0, 'G13A'), nameAt(10.025, 0, 'X'), nameAt(10.018, 0, 'G13A')], ['13', '13A', '13', '13']);
  assert.deepEqual([nameAt(10.05, 0, 'G14'), nameAt(10 + 4 / 60, 0, 'BROKEN')], ['14', undefined]);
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
