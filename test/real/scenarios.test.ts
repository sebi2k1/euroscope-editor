import assert from 'node:assert/strict';
import { test } from 'node:test';
import { History } from '../../src/core/files/history.ts';
import { LineDoc } from '../../src/core/files/linedoc.ts';
import { copyPlane, deletePlanes, dropSpeeds, setOwner, setPlane, setSpeed } from '../../src/core/scenario/edit.ts';
import { builtIn } from '../../src/core/scenario/performance.ts';
import { parseScenario } from '../../src/core/scenario/read.ts';
import { typeOf, type Plane } from '../../src/core/scenario/scenario.ts';
import { textOf } from '../helpers.ts';
import { missing, nameOf, read, scenarios } from './data.ts';

/** What an aircraft is, without where its lines stand in the file. */
const values = ({ id: _, lines, ...rest }: Plane) => ({ ...rest, kinds: Object.keys(lines).sort() });

const skip = scenarios.length === 0 && (missing || 'no scenarios here');

test('scenarios are saved as they were, and nearly every line is understood', { skip }, (t) => {
  let [planes, lines, bad] = [0, 0, 0];
  for (const path of scenarios) {
    const bytes = read(path);
    const doc = new LineDoc(path, bytes);
    const s = parseScenario(doc);
    assert.deepEqual(doc.toBytes(), bytes, path);
    lines += doc.order().filter((id) => doc.text(id).trim() !== '').length;
    bad += s.bad.length;
    planes += s.planes.length;
  }
  t.diagnostic(`${scenarios.length} scenarios, ${planes} aircraft, ${bad} of ${lines} lines not understood`);
  assert.ok(bad < lines / 200);
});

test('writing the values that are there changes nothing', { skip }, () => {
  for (const path of scenarios) {
    const doc = new LineDoc(path, read(path));
    const s = parseScenario(doc);
    for (const p of s.planes) {
      new History().run('', (tx) => {
        const same = { altitude: p.altitude, heading: p.heading, start: p.start, route: p.route ?? undefined, delay: p.delay, request: p.request ?? undefined, taxi: p.taxi || undefined, pilot: p.pilot, variation: String(p.variation ?? '') };
        setPlane(tx, doc, s, p, same);
      });
    }
    // Spaces around a value are all that may go.
    const [before, after] = [read(path), doc.toBytes()].map((b) => textOf(b).split('\n').map((l) => l.replace(/\s*(:|$)\s*/g, '$1').replace(/\s+/g, ' ')));
    assert.deepEqual(after, before, path);
  }
});

test('the speeds of any type can be set and taken out again', { skip }, (t) => {
  let [added, changed] = [0, 0];
  for (const path of scenarios) {
    const doc = new LineDoc(path, read(path));
    const history = new History();
    const before = parseScenario(doc);
    for (const type of new Set(before.planes.map((p) => typeOf(p).toUpperCase()))) {
      if (type === '') continue;
      const own = before.performance.get(type);
      const rows = own ?? builtIn().get(type) ?? builtIn().get('A320')!;
      const { level } = rows[rows.length - 1];
      history.run('', (tx) => setSpeed(tx, doc, before, type, rows, level, 'descent', 123));
      const now = parseScenario(doc);
      assert.deepEqual(now.performance.get(type), rows.map((r) => (r.level === level ? { ...r, descent: 123 } : r)), `${nameOf(path)} ${type}`);
      assert.deepEqual([now.planes, now.ils, now.controllers, now.bad], [before.planes, before.ils, before.controllers, before.bad], `${nameOf(path)} ${type}`);
      if (own) history.undo();
      else history.run('', (tx) => dropSpeeds(tx, doc, type));
      if (own) changed++;
      else added++;
    }
    assert.deepEqual(doc.toBytes(), read(path), path);
  }
  t.diagnostic(`${added} types written into a scenario, ${changed} changed there`);
  assert.ok(added > 0);
});

test('copying, handing over and deleting any aircraft leaves all others alone', { skip }, () => {
  for (const path of scenarios) {
    const doc = new LineDoc(path, read(path));
    const history = new History();
    const start = parseScenario(doc).planes;
    // Every fourth one is enough for the large files.
    for (let n = 0; n < start.length; n += start.length > 40 ? 4 : 1) {
      const all = parseScenario(doc);
      const plane = all.planes[n];
      const others = all.planes.filter((p) => p !== plane).map(values);
      const steps: [name: string, run: () => void, own: number][] = [
        ['copy', () => history.run('', (tx) => copyPlane(tx, doc, all, plane, 'ZZTOP99')), 2],
        ['hand over', () => history.run('', (tx) => setOwner(tx, doc, plane, 'ZZ_NEW_GND')), 1],
        ['delete', () => history.run('', (tx) => deletePlanes(tx, doc, [plane])), 0],
      ];
      for (const [name, run, own] of steps) {
        run();
        const now = parseScenario(doc);
        const mine = now.planes.filter((p) => p.id === plane.id || p.callsign === 'ZZTOP99');
        assert.equal(mine.length, own, `${nameOf(path)} ${plane.callsign}: ${name}`);
        assert.deepEqual(now.planes.filter((p) => !mine.includes(p)).map(values), others, `${nameOf(path)} ${plane.callsign}: ${name}`);
        assert.deepEqual(now.controllers.map((c) => c.owner), all.controllers.map((c) => c.owner));
        history.undo();
      }
    }
    assert.deepEqual(doc.toBytes(), read(path), path);
  }
});
