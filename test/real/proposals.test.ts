import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LineDoc } from '../../src/core/files/linedoc.ts';
import { distance, type LatLon } from '../../src/core/geo/coords.ts';
import { milesBetween } from '../../src/core/geo/great-circle.ts';
import { parseFleet } from '../../src/core/plugins/aircraft.ts';
import { parseStands } from '../../src/core/plugins/stands.ts';
import { expand } from '../../src/core/scenario/flight-plan.ts';
import type { Taxi } from '../../src/core/sector/ese.ts';
import { EseModel } from '../../src/core/sector/ese-model.ts';
import { servicesAt } from '../../src/core/traffic/airlines.ts';
import { FLIGHTS } from '../../src/core/traffic/airlines-data.ts';
import { airportOf } from '../../src/core/traffic/airports.ts';
import { trackIn, trackText, trackTo } from '../../src/core/traffic/airway-search.ts';
import { NavData } from '../../src/core/traffic/navdata.ts';
import { listedStand } from '../../src/core/traffic/parking.ts';
import { propose } from '../../src/core/traffic/proposals.ts';
import { textOf } from '../helpers.ts';
import { files, named, read } from './data.ts';

/** Proposed flights with EuroScope's real tables of all points and airways. */

const PUBLIC = 'testdata/ekdk-sectorfiles/';
const tablesIn = (folder: string) => ['isec.txt', 'airway.txt'].flatMap((name) => named(name, folder).slice(0, 1));
function openTables(folder: string): NavData {
  const [points = '', airways = ''] = tablesIn(folder).map((path) => textOf(read(path)));
  return new NavData(points, airways);
}
const milesAlong = (stops: readonly LatLon[]): number => stops.slice(1).reduce((sum, stop, i) => sum + milesBetween(stops[i], stop), 0);

test('to and from every airport there is a short way over open airways that can be read again', { skip: tablesIn(PUBLIC).length < 2 && 'no table of airways here, run `npm run testdata` first' }, (t) => {
  const nav = openTables(PUBLIC);
  let [flown, straight] = [0, 0];
  for (const home of Object.keys(FLIGHTS).map((code) => airportOf(code)!)) {
    // Without a sector file, the points around the airport stand for the ends of SIDs and STARs.
    const around = nav.fixes.filter((fix) => distance(fix, home) > 30_000 && distance(fix, home) < 90_000 && nav.legsFrom(fix).length > 0 && nav.legsTo(fix).length > 0);
    [...new Set(servicesAt(home.code).map((s) => s.airport))].forEach((airport, nth) => {
      const over = (fix: LatLon) => milesAlong([home, fix, airport]);
      const gate = around.reduce((best, fix) => (over(fix) < over(best) ? fix : best));
      const isOut = nth % 2 === 0;
      const { fixes, ways } = isOut ? trackTo(airport, gate, nav) : trackIn(airport, gate, nav);
      const text = trackText({ fixes, ways });
      const name = `${home.code} ${isOut ? 'to' : 'from'} ${airport.code}: ${text}`;
      assert.deepEqual(expand(text, (point) => nav.place(point) !== undefined, nav.airways), fixes.map((f) => f.name), name);
      for (const [i, way] of ways.entries()) {
        assert.ok(way === 'DCT' || nav.legsFrom(fixes[i]).some((leg) => leg.airway === way && leg.fix.name === fixes[i + 1].name), `${name}, ${way} after ${fixes[i].name}`);
      }
      const chosen = { id: 0, kind: isOut ? ('SID' as const) : ('STAR' as const), airport: home.code, runway: '', name: 'X', points: [gate.name] };
      const { plan, points } = propose({ callsign: '', type: '', airport: airport.code }, chosen, { ...home, role: isOut ? 'departure' : 'arrival', procedures: [chosen], places: nav.place, nav }, [])!;
      assert.equal(plan, isOut ? text : `${text} X`);
      assert.ok(plan.length < 400 && points.join(' ').length < 400, `${name} fits into a line`);
      const [miles, least] = [milesAlong(isOut ? [...fixes, airport] : [airport, ...fixes]), milesBetween(gate, airport)];
      assert.ok(miles < 1.3 * least + 60, `${name}: ${Math.round(miles)} instead of ${Math.round(least)} NM`);
      flown += miles;
      straight += least;
    });
  }
  t.diagnostic(`${((flown / straight - 1) * 100).toFixed(1)} % longer than straight ahead`);
  assert.ok(flown < 1.07 * straight);
});

const packages = files.filter((path) => /\.ese$/i.test(path)).flatMap((path) => {
  const { procedures, pieces } = new EseModel(new LineDoc(path, read(path), { sections: true }));
  const known = procedures.filter((p) => p.airport in FLIGHTS);
  return known.length > 0 ? [{ folder: `${path.split('/')[0]}/`, procedures: known, pieces }] : [];
});

test('every SID and STAR of the airports in the tables gets a flight that fits into a scenario', { skip: packages.length === 0 && 'no package with these airports here' }, (t) => {
  for (const { folder, procedures } of packages) {
    const nav = openTables(folder);
    for (const chosen of procedures) {
      const role = chosen.kind === 'SID' ? 'departure' : 'arrival';
      const ofRunway = procedures.filter((p) => p.airport === chosen.airport && p.kind === chosen.kind && p.runway === chosen.runway);
      const { plan, points } = propose({ callsign: '', type: '', airport: '' }, chosen, { ...airportOf(chosen.airport)!, role, procedures: ofRunway, places: nav.place, nav }, [])!;
      const [first, last] = [chosen.points[0], chosen.points.at(-1)!];
      const isJoined = role === 'departure' ? `${plan} `.startsWith(`${last} `) : ` ${plan}`.endsWith(chosen.name === first ? ` ${first}` : ` ${first} ${chosen.name}`);
      assert.ok(isJoined, `${chosen.airport} ${chosen.name}: ${plan}`);
      // EuroScope reads 511 characters of a line, and a flight plan has some more in it than the route.
      assert.ok(`$ROUTE:${[...chosen.points, ...points].join(' ')}`.length <= 511 && plan.length < 400, `${chosen.airport} ${chosen.name}`);
    }
    t.diagnostic(`${procedures.length} SIDs and STARs`);
  }
});

const withStands = packages.filter(({ folder }) => named('grpluginstands.txt', folder).length > 0);

test('nearly all stands of these airports get a departure that suits them', { skip: withStands.length === 0 && 'no package with a list of their stands here' }, (t) => {
  for (const { folder, procedures, pieces } of withStands) {
    const nav = openTables(folder);
    const textIn = (name: string) => new TextDecoder().decode(read(named(name, folder)[0]));
    const stands = parseStands(textIn('grpluginstands.txt'));
    const fleet = parseFleet(textIn('icao_aircraft.json'), textIn('grpluginoperatorinfo.txt'));
    const ends = pieces.filter((p): p is Taxi => p.kind === 'taxi' && p.end !== '').map((leadIn) => ({ leadIn, stand: listedStand(leadIn, stands) }));
    const names = new Set(stands.flatMap(({ name }) => [name, `G${name}`]));
    const listed = ends.filter(({ leadIn }) => names.has(leadIn.end));
    const right = listed.filter(({ leadIn, stand }) => stand && leadIn.end.endsWith(stand.name));
    assert.ok(right.length > 0.95 * listed.length, 'lines end at the stands that they are named after');
    const fits = [...new Set(procedures.map((p) => p.airport))].flatMap((code) => {
      const home = airportOf(code)!;
      const sids = procedures.filter((p) => p.airport === code && p.kind === 'SID');
      const area = { ...home, role: 'departure' as const, procedures: sids.filter((p) => p.runway === sids[0].runway), places: nav.place, nav, fleet };
      const here = ends.filter(({ leadIn, stand }) => stand && distance(leadIn.pts[0], home) < 6000);
      return here.map(({ stand }) => propose({ callsign: '', type: '', airport: '' }, undefined, { ...area, stand }, [])!.fit!);
    });
    const suited = fits.filter(({ misfit }) => misfit === 0);
    t.diagnostic(`${suited.length} of ${fits.length}`);
    assert.ok(suited.length > 0.85 * fits.length);
  }
});
