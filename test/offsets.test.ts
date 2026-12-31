import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LatLon } from '../src/core/geo/coords.ts';
import * as edit from '../src/core/sector/edit.ts';
import { checkLines } from '../src/core/sector/map-checks.ts';
import { openEse, openSct } from './helpers.ts';

const GROUND = '[GROUND]\nOFFSET:0.1:0.2\nTAXI:A:20\nCOORD:48.0:11.0\nCOORD:48.1:11.0\nOFFSET:0:0\nTAXI:B:20\nCOORD:48.0:11.0\nCOORD:48.1:11.0\n';

const isAt = (p: LatLon, lat: number, lon: number) => assert.ok(Math.abs(p.lat - lat) < 1e-6 && Math.abs(p.lon - lon) < 1e-6, `${p.lat} ${p.lon}, not ${lat} ${lon}`);

test('OFFSET shifts what is read and is taken out again when writing', () => {
  const { doc, history, taxi } = openEse(GROUND);
  isAt(taxi(0).pts[0], 48.1, 11.2);
  isAt(taxi(1).pts[0], 48, 11);
  history.run('move', (tx) => edit.moveTogether(tx, doc, [taxi(0).pts[0]], { lat: 48.15, lon: 11.25 }));
  assert.equal(doc.text(3), 'COORD:48.0500000:11.0500000');
  isAt(taxi(0).pts[0], 48.15, 11.25);
});

test('new pieces and points are where they were drawn, whatever the OFFSET is there', () => {
  const { doc, history, taxi, saved } = openEse(GROUND);
  const pts = [{ lat: 48.2, lon: 11.4 }, { lat: 48.3, lon: 11.4 }];
  history.run('add', (tx) => {
    edit.insertVertex(tx, doc, taxi(0), 0, { lat: 48.15, lon: 11.25 });
    edit.addTaxi(tx, doc, { name: 'C', speed: '20', flag: null, end: '' }, pts, taxi(0));
  });
  assert.deepEqual([taxi(0), taxi(1), taxi(2)].map((t) => t.name), ['A', 'C', 'B']);
  isAt(taxi(0).pts[1], 48.15, 11.25);
  isAt(taxi(1).pts[0], 48.2, 11.4);
  assert.match(saved(), /TAXI:C:20\nCOORD:48\.1000000:11\.2000000\nCOORD:48\.2000000:11\.2000000\nOFFSET:0:0/);
});

test('an OFFSET counts in every section, until the next one', () => {
  const { model } = openSct(`[RUNWAY]
OFFSET:N048.00.00.000:E011.00.00.000:N049.00.00.000:E012.00.00.000
08 26 080 260 N050.00.00.000 E008.00.00.000 N050.00.00.000 E008.01.00.000 EDXX
[FIXES]
ABCDE N050.00.00.000 E008.00.00.000
OFFSET:0:0
FGHIJ N050.00.00.000 E008.00.00.000
`);
  isAt(model.runways[0].ends[0], 51, 9);
  isAt(model.place('ABCDE')!, 51, 9);
  isAt(model.place('FGHIJ')!, 50, 8);
});

test('an OFFSET that can’t be read is told, and the one before it goes on', () => {
  const { doc, model } = openSct('[GEO]\nOFFSET:1:1\nOFFSET:1:north\nEDXX N048.00.00.000 E011.00.00.000 N048.00.00.000 E011.01.00.000\n[VOR]\nOFFSET:1\n');
  isAt(model.segments('GEO')[0].a, 49, 12);
  assert.deepEqual(checkLines(doc, model.bad).map((f) => f.text), ['[GEO] line 3: This OFFSET line can’t be read.', '[VOR] line 6: This OFFSET line can’t be read.']);
});
