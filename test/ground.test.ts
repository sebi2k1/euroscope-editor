import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EditError, type Tx } from '../src/core/files/history.ts';
import { placeKey } from '../src/core/geo/coords.ts';
import * as edit from '../src/core/sector/edit.ts';
import { buildNetwork } from '../src/core/sector/network.ts';
import { changedLines, openEse } from './helpers.ts';

const SMALL = `[GROUND]
TAXI:A:20:1 ; main
COORD:N048.00.00.000:E011.00.00.000 ; west end
  coord : n048.00.00.000 : e011.00.10.000
COORD:N048.00.00.000:E011.00.20.000
TAXI:A/G1:10:1:G1
COORD:N048.00.00.000:E011.00.20.000
COORD:48.0005:11.0055556
EXIT:08:A:RIGHT:30
COORD:N048.00.03.000:E011.00.00.000
COORD:N048.00.00.000:E011.00.00.000
`;

test('header lines are read with and without a usage flag', () => {
  const { model } = openEse('[GROUND]\nTAXI:A:15\nTAXI:B:15:3\nTAXI:C:15:G1\nTAXI:D:15:1:G2\nTAXI:E:15::G3\nEXIT:08L:A4:LEFT:50 ; x\n');
  const read = model.pieces.map((p) => (p.kind === 'taxi' ? [p.name, p.speed, p.flag, p.end] : [p.runway, p.name, p.side, p.speed]));
  assert.deepEqual(read, [
    ['A', '15', null, ''],
    ['B', '15', 3, ''],
    ['C', '15', null, 'G1'],
    ['D', '15', 1, 'G2'],
    ['E', '15', null, 'G3'],
    ['08L', 'A4', 'LEFT', '50'],
  ]);
});

test('moving a junction keeps the notation, spacing and comment of each line', () => {
  const { doc, history, taxi, exit, saved } = openEse(SMALL);
  history.run('move', (tx) => edit.moveTogether(tx, doc, [taxi(0).pts[0], exit(0).pts[1]], { lat: 48.0001, lon: 11.0001 }));
  assert.deepEqual(changedLines(SMALL, saved()), [
    '-COORD:N048.00.00.000:E011.00.00.000 ; west end',
    '+COORD:N048.00.00.360:E011.00.00.360 ; west end',
    '-COORD:N048.00.00.000:E011.00.00.000',
    '+COORD:N048.00.00.360:E011.00.00.360',
  ]);
  history.run('move', (tx) => edit.moveTogether(tx, doc, [taxi(0).pts[1], taxi(1).pts[1]], { lat: 48.0002, lon: 11.0002 }));
  assert.match(saved(), /\n {2}coord : n048\.00\.00\.720 : e011\.00\.00\.720\n/);
  assert.match(saved(), /\nCOORD:48\.0002000:11\.0002000\n/);
  // Both notations have to land on the same place, or the junction would fall apart.
  const [a, b] = [taxi(0).pts[1], taxi(1).pts[1]];
  assert.equal(placeKey(a), placeKey(b));
  history.undo();
  history.undo();
  assert.equal(saved(), SMALL);
});

test('text after a coordinate survives a move, even without a semicolon', () => {
  const { doc, history, taxi, saved } = openEse('[GROUND]\nTAXI:A:20\nCOORD:N048.00.00.000:E011.00.00.000 old stand\nCOORD:N048.00.01.000:E011.00.00.000\n');
  history.run('move', (tx) => edit.moveTogether(tx, doc, [taxi(0).pts[0]], { lat: 48, lon: 11.001 }));
  assert.match(saved(), /COORD:N048\.00\.00\.000:E011\.00\.03\.600 old stand\n/);
});

test('header values change in place', () => {
  const cases: [string, Partial<edit.TaxiValues>, string][] = [
    ['TAXI:A:15', { speed: '20' }, 'TAXI:A:20'],
    ['TAXI:A:15', { end: 'G1' }, 'TAXI:A:15:G1'],
    ['TAXI:A:15', { flag: 1 }, 'TAXI:A:15:1'],
    ['TAXI:A:15:G1', { flag: 1 }, 'TAXI:A:15:1:G1'],
    ['TAXI:A:15:1:G1', { flag: null }, 'TAXI:A:15:G1'],
    ['TAXI:A:15:1:G1', { end: '' }, 'TAXI:A:15:1'],
    ['TAXI:A:15::G1', { end: 'G2' }, 'TAXI:A:15::G2'],
    ['TAXI : A : 15 : 1 ; note', { name: 'B', end: 'H1' }, 'TAXI : B : 15 : 1:H1 ; note'],
    ['TAXI:A:15:1:G1 ; note', { name: 'A/G1', speed: '10', flag: 3, end: 'G1A' }, 'TAXI:A/G1:10:3:G1A ; note'],
  ];
  for (const [before, change, after] of cases) {
    const { doc, history, taxi } = openEse(`[GROUND]\n${before}\n`);
    history.run('edit', (tx) => edit.setTaxi(tx, doc, taxi(0), change));
    assert.equal(doc.text(1), after);
  }
});

test('values that EuroScope couldn’t read are refused, and nothing changes', () => {
  const { doc, history, taxi, exit, saved } = openEse(SMALL);
  const refused: Record<string, (tx: Tx) => void> = {
    'a colon in a name': (tx) => edit.setTaxi(tx, doc, taxi(0), { name: 'A:B' }),
    'a semicolon in a name': (tx) => edit.setExit(tx, doc, exit(0), { name: 'A;B' }),
    'no name': (tx) => edit.setTaxi(tx, doc, taxi(0), { name: ' ' }),
    'no exit name': (tx) => edit.setExit(tx, doc, exit(0), { name: '' }),
    'no runway': (tx) => edit.setExit(tx, doc, exit(0), { runway: '' }),
    'an end point name that reads as a usage flag': (tx) => edit.setTaxi(tx, doc, taxi(0), { end: '42' }),
    'a speed that is no number': (tx) => edit.setTaxi(tx, doc, taxi(0), { speed: 'fast' }),
    'no speed': (tx) => edit.setExit(tx, doc, exit(0), { speed: '' }),
    'a side that is neither left nor right': (tx) => edit.setExit(tx, doc, exit(0), { side: 'MIDDLE' }),
    'a piece with one point': (tx) => edit.deleteVertex(tx, doc, taxi(1), 0),
    'a position off the globe': (tx) => edit.moveTogether(tx, doc, [taxi(0).pts[0]], { lat: 95, lon: 11 }),
    'a position without numbers': (tx) => edit.moveTogether(tx, doc, [taxi(0).pts[0]], { lat: NaN, lon: 11 }),
  };
  for (const [what, run] of Object.entries(refused)) assert.throws(() => history.run('edit', run), EditError, what);
  assert.equal(saved(), SMALL);
});

test('splitting moves the end point name to the second half and leaves the rest alone', () => {
  const { doc, history, taxi, saved } = openEse(
    '[GROUND]\nTAXI:A:20:1:G1 ; note\nCOORD:N048.00.00.000:E011.00.00.000\nCOORD:N048.00.00.000:E011.00.10.000 ; mid\nCOORD:N048.00.00.000:E011.00.20.000\n\nTAXI:B:20\n',
  );
  history.run('split', (tx) => edit.splitPiece(tx, doc, taxi(0), 1));
  assert.equal(
    saved(),
    '[GROUND]\nTAXI:A:20:1 ; note\nCOORD:N048.00.00.000:E011.00.00.000\nCOORD:N048.00.00.000:E011.00.10.000 ; mid\n\nTAXI:A:20:1:G1\nCOORD:N048.00.00.000:E011.00.10.000\nCOORD:N048.00.00.000:E011.00.20.000\n\nTAXI:B:20\n',
  );
});

test('joining two pieces works from any pair of ends and keeps end point names at the end', () => {
  const [p, q, r] = ['N048.00.00.000:E011.00.00.000', 'N048.00.00.000:E011.00.10.000', 'N048.00.00.000:E011.00.20.000'];
  for (const aSide of [0, 1] as const) {
    for (const bSide of [0, 1] as const) {
      for (const [aName, bName] of [['', ''], ['', ':G9'], [':S1', ''], [':S1', ':G9']]) {
        const a = aSide === 1 ? [p, q] : [q, p];
        const b = bSide === 0 ? [q, r] : [r, q];
        const block = (header: string, pts: string[]) => `${header}\n${pts.map((c) => `COORD:${c}\n`).join('')}`;
        const text = `[GROUND]\n${block(`TAXI:B:20:1${bName}`, b)}${block(`TAXI:A:20:1${aName}`, a)}`;
        const { doc, history, taxi, saved } = openEse(text);
        const join = () => history.run('join', (tx) => edit.joinPieces(tx, doc, taxi(1), taxi(0), aSide, bSide));
        const what = `${aSide}${aName} ${bSide}${bName}`;
        // The name belongs to the last coordinate. At the joint, or on both far ends, one would be lost.
        const lost = (aName !== '' && aSide === 1) || (bName !== '' && bSide === 1) || (aName !== '' && bName !== '');
        if (lost) {
          assert.throws(join, EditError, what);
          assert.equal(saved(), text, what);
          continue;
        }
        join();
        const [, header, ...coords] = saved().trimEnd().split('\n');
        const pts = coords.map((c) => c.slice(6));
        assert.equal(header, `TAXI:A:20:1${aName}${bName}`, what);
        assert.ok([[p, q, r], [r, q, p]].some((want) => want.join() === pts.join()), `${what}: ${pts}`);
        if (aName !== '') assert.equal(pts[2], p, what);
        if (bName !== '') assert.equal(pts[2], r, what);
        history.undo();
        assert.equal(saved(), text);
      }
    }
  }
});

test('reversing moves whole lines, so comments stay with their coordinate', () => {
  const { doc, history, taxi, saved } = openEse(SMALL);
  history.run('reverse', (tx) => edit.reversePiece(tx, doc, taxi(0)));
  assert.match(
    saved(),
    /^\[GROUND\]\nTAXI:A:20:1 ; main\nCOORD:N048\.00\.00\.000:E011\.00\.20\.000\n {2}coord : n048\.00\.00\.000 : e011\.00\.10\.000\nCOORD:N048\.00\.00\.000:E011\.00\.00\.000 ; west end\n/,
  );
});

test('a new course uses the lines that are there, as far as they go', () => {
  const { doc, history, taxi, saved } = openEse(SMALL);
  const at = (...lons: number[]) => lons.map((lon) => ({ lat: 48, lon }));
  history.run('shorter', (tx) => edit.setPoints(tx, doc, taxi(0), at(11, 11.0055556)));
  const shorter = SMALL.replace(/ {2}coord.*\nCOORD:.*\n/, '  coord : n048.00.00.000 : e011.00.20.000\n');
  assert.equal(saved(), shorter);
  history.run('longer', (tx) => edit.setPoints(tx, doc, taxi(0), at(11, 11.0055556, 11.0083333)));
  assert.equal(saved(), shorter.replace(/( {2}coord.*\n)/, '$1  COORD:n048.00.00.000:e011.00.30.000\n'));
  history.undo();
  history.undo();
  assert.equal(saved(), SMALL);
  assert.throws(() => history.run('none', (tx) => edit.setPoints(tx, doc, taxi(0), at(11))), /two points/);
});

test('changing the order of exits swaps their blocks and keeps the comments around them', () => {
  const text = '[GROUND]\n; first choice\nEXIT:08:A:LEFT:50\nCOORD:N1:E1\n\n; second choice\nEXIT:08:B:LEFT:15\nCOORD:N2:E2\nCOORD:N3:E3\n\nTAXI:A:20\n';
  const { doc, history, exit, saved } = openEse(text);
  history.run('swap', (tx) => edit.swapExits(tx, doc, exit(0), exit(1)));
  assert.equal(
    saved(),
    '[GROUND]\n; first choice\nEXIT:08:B:LEFT:15\nCOORD:N2:E2\nCOORD:N3:E3\n\n; second choice\nEXIT:08:A:LEFT:50\nCOORD:N1:E1\n\nTAXI:A:20\n',
  );
});

test('deleting a piece takes its empty line with it', () => {
  const { doc, history, taxi, saved } = openEse('[GROUND]\nTAXI:A:20\nCOORD:N1:E1\n\nTAXI:B:20\nCOORD:N1:E1\n\n; C is new\nTAXI:C:20\n');
  history.run('delete', (tx) => edit.deletePieces(tx, doc, [taxi(1)]));
  assert.equal(saved(), '[GROUND]\nTAXI:A:20\nCOORD:N1:E1\n\n; C is new\nTAXI:C:20\n');
});

test('new pieces go after the chosen one and copy its style', () => {
  const { doc, history, taxi, saved } = openEse('[GROUND]\r\nTAXI:A:20\r\n  COORD:48.1:11.1\r\n  COORD:48.2:11.2\r\n\r\nTAXI:Z:20\r\n');
  const values = { name: 'B', speed: '15', flag: null, end: 'G1' };
  history.run('add', (tx) => edit.addTaxi(tx, doc, values, [{ lat: 48.2, lon: 11.2 }, { lat: 48.3, lon: 11.3 }], taxi(0)));
  assert.equal(
    saved(),
    '[GROUND]\r\nTAXI:A:20\r\n  COORD:48.1:11.1\r\n  COORD:48.2:11.2\r\n\r\nTAXI:B:15:G1\r\n  COORD:48.2000000:11.2000000\r\n  COORD:48.3000000:11.3000000\r\n\r\nTAXI:Z:20\r\n',
  );
});

test('a file with one [GROUND] section per airport keeps each block in its own', () => {
  const block = (header: string, at: string) => `${header}\nCOORD:${at}:E011.00.00.000\nCOORD:${at}:E011.00.10.000\n`;
  const first = `[GROUND]\n${block('EXIT:08:A:LEFT:50', 'N048.00.00.000')}${block('EXIT:08:B:LEFT:50', 'N048.00.01.000')}`;
  // The second exit here stands further down in its section than the first one does in its own.
  const second = `[GROUND]\n${block('TAXI:Z:15', 'N049.00.00.000')}${block('EXIT:10:C:LEFT:50', 'N049.00.01.000')}`;
  const { doc, history, exit, taxi, model, saved } = openEse(first + second);
  assert.equal(model.pieces.length, 4);
  for (const [a, b] of [[0, 2], [1, 2], [2, 0]]) {
    assert.throws(() => history.run('swap', (tx) => edit.swapExits(tx, doc, exit(a), exit(b))), /different \[GROUND\] sections/);
  }
  assert.equal(saved(), first + second);
  history.run('add', (tx) => edit.addTaxi(tx, doc, { name: 'Y', speed: '15', flag: null, end: '' }, [{ lat: 49, lon: 11 }, { lat: 49, lon: 11.01 }], taxi(0)));
  assert.ok(saved().startsWith(first), 'the new piece stays out of the other section');
  assert.equal(model.pieces.length, 5);
});

test('the first piece creates the [GROUND] section', () => {
  const { doc, history, saved, taxi } = openEse('[POSITIONS]\nx\n');
  const values = { name: 'A', speed: '20', flag: 1, end: '' };
  history.run('add', (tx) => edit.addTaxi(tx, doc, values, [{ lat: 48, lon: 11 }, { lat: 48, lon: 11.001 }]));
  assert.equal(saved(), '[POSITIONS]\nx\n\n[GROUND]\nTAXI:A:20:1\nCOORD:N048.00.00.000:E011.00.00.000\nCOORD:N048.00.00.000:E011.00.03.600\n');
  assert.equal(taxi(0).name, 'A');
  history.undo();
  assert.equal(saved(), '[POSITIONS]\nx\n');
});

test('what is drawn after an undone first piece is what one sees', () => {
  const { doc, history, model, saved } = openEse('[POSITIONS]\nx\n');
  const draw = (name: string) => history.run('draw', (tx) => edit.addTaxi(tx, doc, { name, speed: '15', flag: 1, end: '' }, [{ lat: 48, lon: 11 }, { lat: 48.01, lon: 11 }]));
  draw('A');
  assert.deepEqual(model.pieces.map((p) => p.name), ['A']);
  history.undo();
  draw('B');
  assert.deepEqual(model.pieces.map((p) => p.name), ['B']);
  assert.match(saved(), /TAXI:B:15:1/);
});

test('an odd value in a header line is no obstacle to changing another one', () => {
  const { doc, history, taxi, saved } = openEse('[GROUND]\nTAXI:S1:15:1:101\nCOORD:48:11\nCOORD:48.1:11\nTAXI:A:15kt:1\nCOORD:48:11\nCOORD:48.1:11\n');
  history.run('edit', (tx) => {
    edit.setTaxi(tx, doc, taxi(0), { name: 'S2' });
    edit.setTaxi(tx, doc, taxi(1), { flag: 3 });
  });
  assert.match(saved(), /TAXI:S2:15:1:101\n[^]*TAXI:A:15kt:3\n/);
  assert.throws(() => history.run('edit', (tx) => edit.setTaxi(tx, doc, taxi(0), { end: '102' })), /starts with a letter/);
});

test('the network counts only identical coordinates as joined', () => {
  const { model } = openEse('[GROUND]\nTAXI:A:20\nCOORD:N048.00.00.000:E011.00.00.000\nCOORD:N048.00.01.000:E011.00.00.000\nTAXI:B:20\nCOORD:48.000277778:11.0\nCOORD:48.001:11.0\nTAXI:C:20\nCOORD:48.00101:11.0\nCOORD:48.002:11.0\n');
  const net = buildNetwork(model.pieces);
  assert.deepEqual(net.islands.map((i) => i.map((p) => p.name)), [['A', 'B'], ['C']]);
});
