import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EncodingError } from '../src/core/files/bytes.ts';
import { LineDoc } from '../src/core/files/linedoc.ts';
import { example, latin1, open, openEse } from './helpers.ts';

test('a file without edits is saved byte for byte', () => {
  const cases: Record<string, Uint8Array> = {
    empty: latin1(''),
    'no final line ending': latin1('a\r\nb'),
    'mixed line endings': latin1('a\r\nb\nc\r\n\r\n\nd\r'),
    'windows-1252': latin1('; S\xfcdkopf \x80 \x93x\x94\r\n[GROUND]\r\n'),
    'every byte value': Uint8Array.from({ length: 256 }, (_, i) => i),
    'utf-8 with a byte order mark': new TextEncoder().encode('\ufeff; Südkopf\n[GEO]\n'),
    'EDZZ.ese': example('EDZZ.ese'),
    'EDZZ.sct': example('EDZZ.sct'),
    'EDZZ_GND.asr': example('EDZZ_GND.asr'),
  };
  for (const [name, bytes] of Object.entries(cases)) {
    assert.deepEqual(new LineDoc(name, bytes, { sections: true }).toBytes(), bytes, name);
  }
});

test('an edit changes its own line only', () => {
  const { doc, history, saved } = open('x', 'one\r\n  two ; Caf\xe9\nthree');
  history.run('edit', (tx) => tx.set(doc, 1, '  2 ; Café'));
  assert.equal(saved(), 'one\r\n  2 ; Caf\xe9\nthree');
  history.undo();
  assert.equal(saved(), 'one\r\n  two ; Caf\xe9\nthree');
});

test('new lines take over the line ending of their neighbour', () => {
  const { doc, history, saved } = open('x', 'a\r\nb\r\nc\n');
  history.run('edit', (tx) => {
    tx.insertAfter(doc, 0, ['a2']);
    tx.insertAfter(doc, 2, ['c2']);
  });
  assert.equal(saved(), 'a\r\na2\r\nb\r\nc\nc2\n');
});

test('a file that ends without a line ending keeps ending that way', () => {
  const { doc, history, saved } = open('x', 'a\nb');
  history.run('edit', (tx) => tx.insertAfter(doc, 1, ['c']));
  assert.equal(saved(), 'a\nb\nc');
  history.undo();
  history.run('edit', (tx) => tx.remove(doc, [1]));
  assert.equal(saved(), 'a\n');
});

test('new text is written in the encoding of the file', () => {
  const written = (before: Uint8Array) => {
    const { doc, history } = open('x', before);
    history.run('edit', (tx) => tx.set(doc, 1, 'ß €'));
    return doc.toBytes();
  };
  assert.deepEqual(written(new TextEncoder().encode('ü\nx\n')), new TextEncoder().encode('ü\nß €\n'));
  assert.deepEqual([...written(latin1('\xfc\nx\n'))], [0xfc, 10, 0xdf, 0x20, 0x80, 10]);
});

test('a character the file can’t hold is refused and nothing changes', () => {
  const { doc, history, saved } = open('x', '\xfc\nx\ny\n');
  const edit = () =>
    history.run('edit', (tx) => {
      tx.set(doc, 1, 'fine');
      tx.set(doc, 2, 'Łódź');
    });
  assert.throws(edit, EncodingError);
  assert.equal(saved(), '\xfc\nx\ny\n');
  assert.equal(history.undoLabel, undefined);
});

test('UTF-16 files are refused', () => {
  assert.throws(() => new LineDoc('x', Uint8Array.from([0xff, 0xfe, 65, 0])), /UTF-16/);
});

test('undo and redo take a whole edit back and repeat it, with the section it added', () => {
  const [before, after] = ['; top\n[GEO]\na\n', '; top\n; second\n[GEO]\na\n\n[LABELS]\nx\n'];
  const { doc, history, saved } = open('x', before);
  history.run('edit', (tx) => {
    tx.insertAfter(doc, 0, ['; second']);
    tx.insertAt(doc, tx.addSection(doc, 'LABELS'), 1, ['x']);
  });
  assert.equal(saved(), after);
  history.undo();
  assert.equal(saved(), before);
  history.redo();
  assert.equal(saved(), after);
});

test('a section is found in small letters, and right after a byte order mark', () => {
  const ground = 'TAXI:A:20\nCOORD:48:11\nCOORD:48.1:11\n';
  const { model } = openEse(new TextEncoder().encode(`\ufeff[GROUND]\n${ground}[ground]\n${ground}`));
  assert.equal(model.pieces.length, 2);
});
