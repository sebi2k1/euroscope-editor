import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diff } from '../../src/core/files/diff.ts';
import { LineDoc } from '../../src/core/files/linedoc.ts';
import { placeKey } from '../../src/core/geo/coords.ts';
import { moveTogether } from '../../src/core/sector/edit.ts';
import { changedLines, openEse, openSct, textOf } from '../helpers.ts';
import { files, missing, nameOf, read } from './data.ts';

const networks = files.filter((f) => /\.ese$/i.test(f)).filter((f) => textOf(read(f)).includes('[GROUND]'));

test('every real file is saved byte for byte when nothing was edited', { skip: missing }, (t) => {
  for (const file of files) {
    const bytes = read(file);
    const doc = new LineDoc(nameOf(file), bytes, { sections: !/\.(asr|txt)$/i.test(file) });
    assert.ok(Buffer.compare(doc.toBytes(), bytes) === 0, file);
    assert.equal(diff(doc).length, 0, file);
  }
  t.diagnostic(`${files.length} files`);
});

test('the network holds every block and coordinate of [GROUND]', { skip: missing }, (t) => {
  for (const file of networks) {
    const bytes = read(file);
    const { model } = openEse(bytes);
    // Counted straight from the text, without any of the app's code. A file can have several such sections.
    const section = textOf(bytes).split(/^\[GROUND\][^\n]*\n/m).slice(1).map((s) => s.split(/^\[/m)[0]).join('');
    const count = (pattern: RegExp) => section.match(pattern)?.length ?? 0;
    const points = model.pieces.reduce((n, p) => n + p.pts.length, 0);
    const unread = model.bad.filter((b) => !b.used && /^\s*COORD/.test(model.doc.text(b.line))).length;
    assert.equal(model.pieces.filter((p) => p.kind === 'taxi').length, count(/^\s*TAXI\s*:/gm), file);
    assert.equal(model.pieces.filter((p) => p.kind === 'exit').length, count(/^\s*EXIT\s*:/gm), file);
    assert.equal(points + unread, count(/^\s*COORD\s*:/gm), file);
    t.diagnostic(`${nameOf(file)}: ${model.pieces.length} pieces, ${points} points, ${unread} unreadable`);
  }
});

test('the map holds every polygon, line, label and runway of the .sct', { skip: missing }, (t) => {
  for (const file of files.filter((f) => /\.sct$/i.test(f))) {
    const bytes = read(file);
    const { model } = openSct(bytes);
    const sections = textOf(bytes).split(/^(?=\s*\[)/m);
    const lines = (name: string) =>
      sections
        .filter((s) => s.trimStart().toUpperCase().startsWith(`[${name}]`))
        .flatMap((s) => s.split('\n').slice(1))
        .map((l) => l.replace(/;.*/, ''));
    /** Lines with at least this many positions on them. */
    const count = (name: string, positions: number) =>
      lines(name).filter((l) => (l.match(/[NS]\d+(\.\d+)+\s+[EW]\d+(\.\d+)+/g)?.length ?? 0) >= positions).length;
    assert.equal(model.regions.reduce((n, r) => n + r.pts.length, 0), count('REGIONS', 1), `${file} polygon points`);
    assert.equal(model.runways.length, count('RUNWAY', 2), `${file} runways`);
    assert.equal(model.labels.length, count('LABELS', 1), `${file} labels`);
    // Lines between named points count too, and this simple search doesn't see them.
    assert.ok(model.segments('GEO').length >= count('GEO', 2), `${file} lines`);
    t.diagnostic(`${nameOf(file)}: ${model.regions.length} polygons, ${model.segments('GEO').length} lines, ${model.labels.length} labels, ${model.runways.length} runways, ${model.bad.length} unreadable`);
  }
});

test('moving a junction changes exactly the lines that hold its coordinate', { skip: missing }, (t) => {
  for (const file of networks) {
    const bytes = read(file);
    const { doc, history, model } = openEse(bytes);
    const before = textOf(bytes);
    const places = new Map<string, { line: number; lat: number; lon: number }[]>();
    for (const v of model.pieces.flatMap((p) => p.pts)) {
      const key = placeKey(v);
      places.set(key, [...(places.get(key) ?? []), v]);
    }
    const shared = [...places.values()].filter((v) => v.length > 1);
    const step = Math.max(1, Math.floor(shared.length / 60));
    for (let i = 0; i < shared.length; i += step) {
      const [{ lat, lon }] = shared[i];
      history.run('move', (tx) => moveTogether(tx, doc, shared[i], { lat: lat + 0.00002, lon: lon - 0.00003 }));
      const changes = changedLines(before, textOf(doc.toBytes()));
      assert.equal(changes.length, shared[i].length * 2, `${file} junction ${i}`);
      history.undo();
    }
    assert.ok(Buffer.compare(doc.toBytes(), bytes) === 0, file);
    t.diagnostic(`${nameOf(file)}: ${Math.ceil(shared.length / step)} of ${shared.length} junctions moved`);
  }
});
