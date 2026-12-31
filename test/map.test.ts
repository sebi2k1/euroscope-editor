import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EditError, type Tx } from '../src/core/files/history.ts';
import { parseAsr } from '../src/core/screens/asr.ts';
import { setScreenView, setShown } from '../src/core/screens/edit.ts';
import * as edit from '../src/core/sector/edit.ts';
import { changedLines, example, open, openEse, openSct } from './helpers.ts';

const REGIONS = `#define grass 100
#define tarmac 200
[REGIONS]
REGIONNAME EDXX Grass
grass  N048.00.00.000   E011.00.00.000 ; corner
N048.00.00.000 E011.01.00.000
N048.01.00.000 E011.01.00.000
REGIONNAME EDXX Tarmac
tarmac N048.00.10.000 E011.00.10.000
N048.00.10.000 E011.00.20.000
N048.00.20.000 E011.00.20.000
N048.00.20.000 E011.00.10.000
grass N048.00.30.000 E011.00.10.000
N048.00.30.000 E011.00.20.000
N048.00.40.000 E011.00.20.000
`;

test('a region without a name line belongs to the name above it', () => {
  const { model } = openSct(REGIONS);
  assert.deepEqual(model.regions.map((r) => [r.name, r.color, r.pts.length]), [
    ['EDXX Grass', 'grass', 3],
    ['EDXX Tarmac', 'tarmac', 4],
    ['EDXX Tarmac', 'grass', 3],
  ]);
  assert.equal(model.color('tarmac'), 200);
});

test('region points and colours change inside their line', () => {
  const { doc, history, model, saved } = openSct(REGIONS);
  const [grass] = model.regions;
  history.run('edit', (tx) => {
    edit.setPosition(tx, doc, grass.pts[0].line, 0, { lat: 48.5, lon: 11.5 });
    edit.setRegionColor(tx, doc, grass, 'tarmac');
  });
  assert.deepEqual(changedLines(REGIONS, saved()), [
    '-grass  N048.00.00.000   E011.00.00.000 ; corner',
    '+tarmac  N048.30.00.000   E011.30.00.000 ; corner',
  ]);
});

test('deleting the first point of a region keeps its colour', () => {
  const { doc, history, model, saved } = openSct(REGIONS);
  history.run('edit', (tx) => edit.deleteRegionPoint(tx, doc, model.regions[1], 0));
  assert.match(saved(), /REGIONNAME EDXX Tarmac\ntarmac N048\.00\.10\.000 E011\.00\.20\.000\nN048\.00\.20\.000 E011\.00\.20\.000\n/);
  history.run('edit', (tx) => edit.insertRegionPoint(tx, doc, model.regions[1], 0, { lat: 48, lon: 11 }));
  assert.match(saved(), /tarmac N048\.00\.10\.000 E011\.00\.20\.000\nN048\.00\.00\.000 E011\.00\.00\.000\n/);
  assert.throws(() => history.run('edit', (tx) => edit.deleteRegionPoint(tx, doc, model.regions[2], 0)), EditError);
});

test('drawing order changes by moving the region’s own lines, and names stay right', () => {
  const { doc, history, model, saved } = openSct(REGIONS);
  const names = () => model.regions.map((r) => `${r.name}/${r.color}`);
  history.run('up', (tx) => edit.moveRegion(tx, doc, model.regions[0], model.regions[1], model.regions));
  assert.deepEqual(names(), ['EDXX Tarmac/tarmac', 'EDXX Grass/grass', 'EDXX Tarmac/grass']);
  assert.equal(
    saved(),
    `#define grass 100
#define tarmac 200
[REGIONS]
REGIONNAME EDXX Tarmac
tarmac N048.00.10.000 E011.00.10.000
N048.00.10.000 E011.00.20.000
N048.00.20.000 E011.00.20.000
N048.00.20.000 E011.00.10.000
REGIONNAME EDXX Grass
grass  N048.00.00.000   E011.00.00.000 ; corner
N048.00.00.000 E011.01.00.000
N048.01.00.000 E011.01.00.000
REGIONNAME EDXX Tarmac
grass N048.00.30.000 E011.00.10.000
N048.00.30.000 E011.00.20.000
N048.00.40.000 E011.00.20.000
`,
  );
  history.undo();
  assert.equal(saved(), REGIONS);
  for (const [i, j] of [[0, 2], [1, 0], [1, 2], [2, 0], [2, 1]]) {
    const all = model.regions;
    const before = names();
    history.run('move', (tx) => edit.moveRegion(tx, doc, all[i], all[j], all));
    const expected = [...before];
    expected.splice(j, 0, ...expected.splice(i, 1));
    assert.deepEqual(names(), expected, `${i} past ${j}`);
    history.undo();
    assert.equal(saved(), REGIONS);
  }
});

test('renaming and deleting one region doesn’t rename the next one', () => {
  const { doc, history, model, saved } = openSct(REGIONS);
  const names = () => model.regions.map((r) => r.name);
  history.run('rename', (tx) => edit.renameRegion(tx, doc, model.regions[1], 'EDXX Apron', model.regions));
  assert.deepEqual(names(), ['EDXX Grass', 'EDXX Apron', 'EDXX Tarmac']);
  history.undo();
  history.run('rename', (tx) => edit.renameRegion(tx, doc, model.regions[2], 'EDXX Island', model.regions));
  assert.deepEqual(names(), ['EDXX Grass', 'EDXX Tarmac', 'EDXX Island']);
  history.undo();
  history.run('delete', (tx) => edit.deleteRegion(tx, doc, model.regions[1], model.regions));
  assert.deepEqual(names(), ['EDXX Grass', 'EDXX Tarmac']);
  history.run('delete', (tx) => edit.deleteRegion(tx, doc, model.regions[1], model.regions));
  assert.deepEqual(names(), ['EDXX Grass']);
  assert.ok(!saved().includes('Tarmac'));
});

test('the older region form with the name in front of the colour works too', () => {
  const text = '[REGIONS]\nEDXX_1 grass N048.00.00.000 E011.00.00.000\nN048.00.00.000 E011.01.00.000\nN048.01.00.000 E011.01.00.000\n';
  const { doc, history, model, saved } = openSct(text);
  history.run('edit', (tx) => {
    edit.setRegionColor(tx, doc, model.regions[0], '123');
    edit.renameRegion(tx, doc, model.regions[0], 'EDXX_2', model.regions);
  });
  assert.deepEqual(changedLines(text, saved()), [
    '-EDXX_1 grass N048.00.00.000 E011.00.00.000',
    '+EDXX_2 123 N048.00.00.000 E011.00.00.000',
  ]);
});

test('a region behind one of the older form keeps its name when that one is renamed or deleted', () => {
  const text = '[REGIONS]\nEDXX_1 grass N048.00.00.000 E011.00.00.000\nN048.00.00.000 E011.01.00.000\nN048.01.00.000 E011.01.00.000\nred N049.00.00.000 E011.00.00.000\nN049.00.00.000 E011.01.00.000\nN049.01.00.000 E011.01.00.000\n';
  const { doc, history, model } = openSct(text);
  const names = () => model.regions.map((r) => r.name);
  history.run('rename', (tx) => edit.renameRegion(tx, doc, model.regions[0], 'EDXX_2', model.regions));
  assert.deepEqual(names(), ['EDXX_2', 'EDXX_1']);
  history.undo();
  history.run('delete', (tx) => edit.deleteRegion(tx, doc, model.regions[0], model.regions));
  assert.deepEqual(names(), ['EDXX_1']);
});

const GEO = `[GEO]
EDXX Lines   S999.00.00.000 E999.00.00.000 S999.00.00.000 E999.00.00.000
             N048.00.00.000 E011.00.00.000  N048.00.00.000 E011.00.10.000 yellow ; one
             N048.00.00.000 E011.00.10.000 N048.00.10.000 E011.00.10.000
EDXX Other   N048.00.20.000 E011.00.00.000 N048.00.20.000 E011.00.10.000 red
             N048.00.20.000 E011.00.10.000 N048.00.30.000 E011.00.10.000 red
`;

test('line ends, colours and splits change only what they should', () => {
  const { doc, history, model, saved } = openSct(GEO);
  const at = () => model.segments('GEO');
  assert.deepEqual(at().map((s) => s.group), ['EDXX Lines', 'EDXX Lines', 'EDXX Lines', 'EDXX Other', 'EDXX Other']);
  history.run('move', (tx) => edit.moveTogether(tx, doc, [{ line: at()[1].id, pair: 1 }, { line: at()[2].id, pair: 0 }], { lat: 48.001, lon: 11.002 }));
  assert.deepEqual(changedLines(GEO, saved()), [
    '-             N048.00.00.000 E011.00.00.000  N048.00.00.000 E011.00.10.000 yellow ; one',
    '+             N048.00.00.000 E011.00.00.000  N048.00.03.600 E011.00.07.200 yellow ; one',
    '-             N048.00.00.000 E011.00.10.000 N048.00.10.000 E011.00.10.000',
    '+             N048.00.03.600 E011.00.07.200 N048.00.10.000 E011.00.10.000',
  ]);
  history.undo();
  history.run('colour', (tx) => edit.setSegmentColor(tx, doc, at().slice(1, 3), 'white'));
  assert.deepEqual(changedLines(GEO, saved()), [
    '-             N048.00.00.000 E011.00.00.000  N048.00.00.000 E011.00.10.000 yellow ; one',
    '+             N048.00.00.000 E011.00.00.000  N048.00.00.000 E011.00.10.000 white ; one',
    '-             N048.00.00.000 E011.00.10.000 N048.00.10.000 E011.00.10.000',
    '+             N048.00.00.000 E011.00.10.000 N048.00.10.000 E011.00.10.000 white',
  ]);
  history.undo();
  history.run('split', (tx) => edit.splitSegment(tx, doc, at()[1], { lat: 48, lon: 11.001 }));
  assert.match(saved(), / {13}N048\.00\.00\.000 E011\.00\.00\.000 {2}N048\.00\.00\.000 E011\.00\.03\.600 yellow ; one\n {13}N048\.00\.00\.000 E011\.00\.03\.600 N048\.00\.00\.000 E011\.00\.10\.000 yellow\n/);
});

test('deleting the line that names a group hands the name to the next line', () => {
  const { doc, history, model, saved } = openSct(GEO);
  const all = model.segments('GEO');
  history.run('delete', (tx) => edit.deleteSegments(tx, doc, [all[3]], all));
  assert.match(saved(), /\nEDXX Other {3}N048\.00\.20\.000 E011\.00\.10\.000 N048\.00\.30\.000 E011\.00\.10\.000 red\n$/);
  assert.deepEqual(model.segments('GEO').map((s) => s.group), ['EDXX Lines', 'EDXX Lines', 'EDXX Lines', 'EDXX Other']);
  history.undo();
  assert.equal(saved(), GEO);
});

test('labels in both files', () => {
  const sct = openSct('[LABELS]\n"Tower"   N048.00.00.000 E011.00.00.000 red ; old\n');
  sct.history.run('edit', (tx) => edit.setLabel(tx, sct.doc, sct.model.labels[0], { text: 'TWR $1', color: 'white' }));
  assert.equal(sct.saved(), '[LABELS]\n"TWR $1"   N048.00.00.000 E011.00.00.000 white ; old\n');

  const ese = openEse('[FREETEXT]\nN048.00.00.000:E011.00.00.000:EDXX TWY:A ; x\nN048.00.00.000:E011.00.00.000:Lonely\n');
  const [a, lonely] = ese.model.labels;
  assert.equal(lonely.group, 'Default group');
  ese.history.run('edit', (tx) => {
    edit.setLabel(tx, ese.doc, a, { text: 'A1' });
    edit.moveTogether(tx, ese.doc, [{ line: a.id }], { lat: 48.001, lon: 11 });
    edit.setLabel(tx, ese.doc, lonely, { group: 'EDXX TWY' });
    edit.addFreetext(tx, ese.doc, 'EDXX TWY', 'B', { lat: 48, lon: 11 }, a);
  });
  assert.equal(
    ese.saved(),
    '[FREETEXT]\nN048.00.03.600:E011.00.00.000:EDXX TWY:A1 ; x\nN048.00.00.000:E011.00.00.000:EDXX TWY:B\nN048.00.00.000:E011.00.00.000:EDXX TWY:Lonely\n',
  );
  ese.history.run('edit', (tx) => edit.setLabel(tx, ese.doc, ese.model.labels[1], { group: '' }));
  assert.match(ese.saved(), /:Default group:B\n/);
  assert.throws(() => ese.history.run('edit', (tx) => edit.setLabel(tx, ese.doc, ese.model.labels[1], { text: '' })), EditError);
});

test('a label can hold what would end its line elsewhere, and still be moved', () => {
  const { doc, history, model, saved } = openSct('[LABELS]\n"A; B N048.00.00.000 E011.00.00.000" N048.00.00.000 E011.00.00.000 red\n');
  history.run('move', (tx) => edit.moveTogether(tx, doc, [{ line: model.labels[0].id }], { lat: 48.001, lon: 11.001 }));
  assert.equal(saved(), '[LABELS]\n"A; B N048.00.00.000 E011.00.00.000" N048.00.03.600 E011.00.03.600 red\n');
});

test('a line between named points moves with them', () => {
  const { doc, history, model } = openSct('[FIXES]\nABCDE N048.00.00.000 E011.00.00.000\n[GEO]\nLine ABCDE ABCDE N048.00.00.000 E011.01.00.000 red\n');
  const start = () => model.segments('GEO')[0].a;
  assert.equal(start().lat, 48);
  history.run('move', (tx) => tx.set(doc, 1, 'ABCDE N049.00.00.000 E011.00.00.000'));
  assert.equal(start().lat, 49);
});

test('values that EuroScope couldn’t read are refused on the map too', () => {
  const map = `#define grass 100\n${REGIONS.slice(REGIONS.indexOf('[REGIONS]'))}[LABELS]\n"Tower" N048.00.00.000 E011.00.00.000 red\n`;
  const { doc, history, model, saved } = openSct(map);
  const [grass] = model.regions;
  const refused: Record<string, (tx: Tx) => void> = {
    'a region without a name': (tx) => edit.renameRegion(tx, doc, grass, ' ', model.regions),
    'a colour of two words': (tx) => edit.setRegionColor(tx, doc, grass, 'light green'),
    'no colour': (tx) => edit.setRegionColor(tx, doc, grass, ''),
    'a colour that is too large': (tx) => edit.setDefine(tx, doc, model.defines[0].id, 0x1000000),
    'a label without a text': (tx) => edit.setLabel(tx, doc, model.labels[0], { text: ' ' }),
    'a label with a quotation mark': (tx) => edit.setLabel(tx, doc, model.labels[0], { text: 'the "tower"' }),
    'a corner off the globe': (tx) => edit.moveTogether(tx, doc, [grass.pts[0]], { lat: 48, lon: 200 }),
    'a region with two corners': (tx) => edit.addRegion(tx, doc, 'New', 'grass', [{ lat: 48, lon: 11 }, { lat: 48.1, lon: 11 }], model.regions),
  };
  for (const [what, run] of Object.entries(refused)) assert.throws(() => history.run('edit', run), EditError, what);
  assert.equal(saved(), map);
});

test('new areas and lines', () => {
  const { doc, history, model, saved } = openSct(REGIONS);
  const pts = [{ lat: 48, lon: 11 }, { lat: 48, lon: 11.1 }, { lat: 48.1, lon: 11.1 }];
  history.run('add', (tx) => edit.addRegion(tx, doc, 'EDXX New', 'grass', pts, model.regions, model.regions[0]));
  assert.deepEqual(model.regions.map((r) => r.name), ['EDXX Grass', 'EDXX New', 'EDXX Tarmac', 'EDXX Tarmac']);
  history.run('add', (tx) => edit.addLines(tx, doc, 'EDXX Lines', 'grass', pts));
  assert.match(saved(), /\n\n\[GEO\]\nEDXX Lines N048\.00\.00\.000 E011\.00\.00\.000 N048\.00\.00\.000 E011\.06\.00\.000 grass\nN048\.00\.00\.000 E011\.06\.00\.000 N048\.06\.00\.000 E011\.06\.00\.000 grass\n$/);
  history.undo();
  history.undo();
  assert.equal(saved(), REGIONS);
});

test('a new area behind one that shares its name line with the next leaves the next its name', () => {
  const two = ['[REGIONS]', 'REGIONNAME Taxi', 'grass N048.00.00.000 E011.00.00.000', ' N048.00.01.000 E011.00.00.000', ' N048.00.01.000 E011.00.01.000', 'grass N049.00.00.000 E011.00.00.000', ' N049.00.01.000 E011.00.00.000', ' N049.00.01.000 E011.00.01.000', ''].join('\n');
  const { doc, history, model, saved } = openSct(two);
  const pts = [{ lat: 48, lon: 11 }, { lat: 48, lon: 11.1 }, { lat: 48.1, lon: 11.1 }];
  assert.deepEqual(model.regions.map((r) => r.name), ['Taxi', 'Taxi']);
  history.run('add', (tx) => edit.addRegion(tx, doc, 'New', 'grass', pts, model.regions, model.regions[0]));
  assert.deepEqual(model.regions.map((r) => r.name), ['Taxi', 'New', 'Taxi']);
  history.undo();
  assert.equal(saved(), two);
});

test('a screen gains and loses items next to their neighbours', () => {
  const { doc, history, saved } = open('EDZZ_GND.asr', example('EDZZ_GND.asr'));
  const before = saved();
  history.run('edit', (tx) =>
    setShown(tx, doc, parseAsr(doc), [{ type: 'Regions', name: 'EDZZ New' }, { type: 'Fixes', name: 'ABC' }], [{ type: 'Geo', name: 'EDZZ Holding' }]),
  );
  const lines = saved().split('\r\n');
  assert.equal(lines[lines.indexOf('Regions:EDZZ New:polygon') - 1], 'Regions:EDZZ Buildings:polygon');
  assert.deepEqual(lines.slice(3, 5), ['Fixes:ABC:symbol', 'Fixes:ABC:name']);
  assert.ok(!lines.includes('Geo:EDZZ Holding:'));
  assert.equal(lines.length, before.split('\r\n').length + 2);
  history.undo();
  assert.equal(saved(), before);

  history.run('view', (tx) => setScreenView(tx, doc, parseAsr(doc), { lat1: 1, lon1: 2, lat2: 3, lon2: 4 }, 90));
  assert.deepEqual(changedLines(before, saved()), [
    '-DisplayRotation:10.00000\r',
    '+DisplayRotation:90.00000\r',
    '-WINDOWAREA:55.192201:5.392315:55.209201:5.448715\r',
    '+WINDOWAREA:1.000000:2.000000:3.000000:4.000000\r',
  ]);
});

test('the example screen is read as a screen', () => {
  const screen = parseAsr(open('x', example('EDZZ_GND.asr')).doc);
  assert.equal(screen.rotation, 10);
  assert.equal(screen.drawsSector, true);
  assert.equal(screen.items.filter((i) => i.type === 'Regions').length, 5);
  assert.deepEqual(screen.items[0], { id: 3, type: 'Free Text', name: 'EDZZ TWY\\A1', attr: 'freetext' });
});
