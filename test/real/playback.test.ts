import assert from 'node:assert/strict';
import { test } from 'node:test';
import { angleBetween, bearing, distance } from '../../src/core/geo/coords.ts';
import { MILE } from '../../src/core/geo/units.ts';
import { builtIn, parsePerformance } from '../../src/core/scenario/performance.ts';
import { runwayIn } from '../../src/core/scenario/scenario.ts';
import { isTooClose } from '../../src/core/simulation/sequence.ts';
import { sampleAt, type Track } from '../../src/core/simulation/track.ts';
import { wakeOf } from '../../src/core/simulation/wake.ts';
import { openScenario, textOf } from '../helpers.ts';
import { example26 } from '../playing.ts';
import { missing, named, nameOf, read, scenarios } from './data.ts';
import { playReal } from './playing.ts';

/** Plays every real scenario and looks whether these could be real flights, without using how they were worked out. */

const skip = (scenarios.length === 0 || named('isec.txt', 'testdata/').length === 0) && 'no scenarios or no table of points here, run `npm run testdata` first';

function looksReal({ samples }: Track, elevation: number, name: string): void {
  for (const [i, s] of samples.entries()) {
    assert.ok(Object.values(s).every(Number.isFinite), name);
    assert.ok(s.altitude >= elevation && s.speed < 600, `${name}: ${Math.round(s.altitude)} ft, ${Math.round(s.speed)} kt`);
    if (i === 0) continue;
    const last = samples[i - 1];
    // Two seconds lie between them.
    assert.ok(Math.abs(distance(last, s) - (s.speed * MILE) / 1800) < 1, `${name} jumps`);
    assert.ok(angleBetween(last.heading, s.heading) <= 6.01, `${name} turns at once`);
  }
}

test('every aircraft of the scenarios flies like one, and everyone with a runway takes off or lands there', { skip }, (t) => {
  const n = { moving: 0, arrivals: 0, arrived: 0, landed: 0, departures: 0, points: 0, near: 0, gaps: 0, close: 0 };
  for (const path of scenarios) {
    const { tracks, arrivals, takeOffs, scenario, movers } = playReal(path);
    const elevation = scenario.altitude?.feet ?? 0;
    n.moving += tracks.size;
    n.departures += takeOffs.size;
    for (const { plane, role, path: way } of movers) {
      const track = tracks.get(plane.id);
      const name = `${nameOf(path)} ${plane.callsign}`;
      if (!track) continue;
      looksReal(track, elevation, name);
      if (takeOffs.has(plane.id)) assert.ok(track.samples.some((s) => s.altitude > elevation + 500), `${name} doesn’t take off`);
      if (role !== 'arrival') continue;
      n.arrivals++;
      if (track.arrival !== undefined) n.arrived++;
      const end = way.at(-1);
      if (!end) continue;
      for (const { at } of way.slice(0, -1).filter((p) => distance(p.at, end.at) < 150_000)) {
        const away: number = Math.min(...track.samples.map((s) => distance(s, at))) / MILE;
        assert.ok(away < 5, `${name} passes a point ${away.toFixed(1)} NM away`);
        n.points++;
        if (away < 2) n.near++;
      }
      const ils = scenario.ils.find((i) => i.runway === runwayIn(end.name));
      if (!ils?.far) continue;
      n.landed++;
      assert.ok(track.arrival !== undefined, `${name} doesn’t land`);
      const down = sampleAt(track, track.arrival)!;
      assert.ok(distance(down, ils) < 100 && angleBetween(down.heading, bearing(ils, ils.far)) < 5, `${name} misses the runway`);
      assert.ok(Math.abs(down.altitude - elevation - 50) < 10, `${name} is ${Math.round(down.altitude - elevation)} ft over the threshold`);
    }
    for (const list of arrivals.values()) {
      for (const { plane, at, gap } of list) {
        if (gap?.miles === undefined) continue;
        n.gaps++;
        if (isTooClose(gap)) n.close++;
        // Nobody can be further away than the way is long. One that ends in the air is at its last point a moment early.
        const [ahead, own] = [gap.ahead, plane].map((p) => sampleAt(tracks.get(p.id)!, at - gap.seconds)!);
        assert.ok(distance(ahead, own) / MILE < gap.miles + 0.2, `${nameOf(path)} ${plane.callsign}`);
      }
    }
  }
  t.diagnostic(`${scenarios.length} scenarios: ${JSON.stringify(n)}`);
  assert.ok(n.arrived > n.arrivals * 0.97 && n.near > n.points * 0.98);
});

test('every type in a table of speeds is read, unless it is mistyped', { skip: missing }, (t) => {
  for (const path of named('aircraftperformance.txt', '')) {
    // A type can be in it twice, and one without any line of speeds is no use.
    const blocks = new Map(textOf(read(path)).split(/^PERFAC:/m).slice(1).filter((b) => b.includes('PERFLINE')).map((b) => [/^\w+/.exec(b)![0], b]));
    const types = [...blocks].filter(([, b]) => !/^PERFLINE:\d+(:\d+){0,2}:\d{4}/m.test(b)).map(([type]) => type);
    assert.ok(types.length >= blocks.size - 2, path);
    const table = parsePerformance(textOf(read(path)));
    assert.deepEqual([...table.keys()].sort(), types.sort(), path);
    t.diagnostic(`${nameOf(path)}: ${types.length} types, ${blocks.size - types.length} mistyped`);
  }
});

const [categories] = named('icao_aircraft.txt', 'testdata/TorontoFiles/');

test('the wake turbulence categories are those of ICAO', { skip: categories === undefined && 'no list of them here, run `npm run testdata` first' }, (t) => {
  const known = new Map([...textOf(read(categories)).matchAll(/^(\w+)\t([JHML])/gm)].map(([, type, category]) => [type, category]));
  const plane = openScenario(example26).plane('MUS7');
  const types = [...builtIn().keys()].filter((type) => known.has(type));
  const own = types.map((type) => [type, wakeOf({ ...plane, plan: { ...plane.plan!, type } }, 'ICAO')]);
  assert.deepEqual(own, types.map((type) => [type, known.get(type)]));
  t.diagnostic(`${types.length} types`);
});
