import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { applyPatch } from '../src/core/files/apply.ts';
import { rewriteAs } from '../src/core/files/compare.ts';
import { diff } from '../src/core/files/diff.ts';
import type { Tx } from '../src/core/files/history.ts';
import type { LineDoc } from '../src/core/files/linedoc.ts';
import { parsePatch, toPatch } from '../src/core/files/patch.ts';
import { example, latin1, open } from './helpers.ts';

/** Applies a patch with git, as an independent judge of what it says. */
function gitApply(name: string, before: Uint8Array, patch: Uint8Array): Uint8Array {
  const dir = mkdtempSync(join(tmpdir(), 'ese-'));
  try {
    writeFileSync(join(dir, name), before);
    writeFileSync(join(dir, 'x.patch'), patch);
    execFileSync('git', ['-c', 'core.autocrlf=false', 'apply', '--whitespace=nowarn', 'x.patch'], { cwd: dir, env: { ...process.env, GIT_CEILING_DIRECTORIES: tmpdir(), GIT_CONFIG_NOSYSTEM: '1' } });
    return new Uint8Array(readFileSync(join(dir, name)));
  } finally {
    rmSync(dir, { recursive: true });
  }
}

function edited(content: string | Uint8Array, edit: (tx: Tx, doc: LineDoc) => void) {
  const file = open('EDZZ.ese', content);
  file.history.run('edit', (tx) => edit(tx, file.doc));
  return file;
}

const reapply = (content: string | Uint8Array, patch: Uint8Array) => {
  const file = open('EDZZ.ese', content);
  const results = file.history.run('apply', (tx) => applyPatch(tx, file.doc, parsePatch(patch)[0]));
  return { ...file, outcomes: results.map((r) => r.outcome) };
};

test('no edit, no patch', () => {
  assert.equal(toPatch(open('x', example('EDZZ.ese')).doc), null);
});

test('git and this app read the patch the same way', () => {
  const cases: [string, string | Uint8Array, (tx: Tx, doc: LineDoc) => void][] = [
    ['one line in a Windows-1252 file', example('EDZZ.ese'), (tx, doc) => tx.set(doc, 124, `${doc.text(124)} geändert`)],
    ['first and last line', 'a\nb\nc\nd\ne\nf\ng\nh', (tx, doc) => (tx.set(doc, 0, 'A'), tx.set(doc, 7, 'H'))],
    ['lines after an open end', 'a\nb', (tx, doc) => void tx.insertAfter(doc, 1, ['c', 'd'])],
    ['removing the open last line', 'a\nb\nc', (tx, doc) => tx.remove(doc, [2])],
    ['emptying a file', 'a\nb', (tx, doc) => tx.remove(doc, [0, 1])],
    ['filling an empty file', '', (tx, doc) => void tx.insertAt(doc, 0, 0, ['a'])],
    ['moved blocks', 'a\nb\nc\nd\ne\nf\ng\nh\ni\nj\n', (tx, doc) => tx.swap(doc, [0, 1], [8, 9])],
    ['mixed line endings', 'a\r\nb\nc\r\nd\n', (tx, doc) => (tx.set(doc, 0, 'x'), void tx.insertAfter(doc, 1, ['y']))],
  ];
  for (const [name, content, edit] of cases) {
    const bytes = typeof content === 'string' ? latin1(content) : content;
    const file = edited(bytes, edit);
    const want = file.doc.toBytes();
    const patch = toPatch(file.doc)!;
    // Git has no text form for creating a file's first line without the file, so it only judges the rest.
    if (bytes.length > 0 && want.length > 0) assert.deepEqual(gitApply('EDZZ.ese', bytes, patch), want, `git: ${name}`);
    if (bytes.length > 0) assert.deepEqual(reapply(bytes, patch).doc.toBytes(), want, `app: ${name}`);
  }
});

test('a line that was removed and written again is no change', () => {
  const again = edited('a\n\nb\nc\n', (tx, doc) => {
    tx.insertAfter(doc, 0, ['']);
    tx.remove(doc, [1]);
  });
  assert.deepEqual(diff(again.doc), []);
  const partly = edited('[GROUND]\nTAXI:A:20\n\nTAXI:B:20\n', (tx, doc) => {
    tx.insertAfter(doc, 1, ['', 'TAXI:NEW:20']);
  });
  assert.deepEqual(diff(partly.doc).flatMap((h) => h.rows.map((r) => r.kind + partly.doc.text(r.id))), [' [GROUND]', ' TAXI:A:20', '+', '+TAXI:NEW:20', ' ', ' TAXI:B:20']);
});

const BASE = '[GROUND]\nTAXI:A:20\nCOORD:1:1\nCOORD:2:2\nTAXI:B:20\nCOORD:2:2\nCOORD:3:3\nTAXI:C:20\nCOORD:3:3\nCOORD:4:4\n';

test('changes move over to a newer file', () => {
  const patch = toPatch(edited(BASE, (tx, doc) => tx.set(doc, 7, 'TAXI:C:15')).doc)!;
  const newer = BASE.replace('[GROUND]\n', '[GROUND]\nTAXI:NEW:20\nCOORD:9:9\n').replace('COORD:3:3\nTAXI:C', 'COORD:3:4\nTAXI:C');
  const { saved, outcomes } = reapply(newer, patch);
  assert.deepEqual(outcomes, ['applied']);
  assert.equal(saved(), newer.replace('TAXI:C:20', 'TAXI:C:15'));
});

test('in a file that mixes line endings, applied changes end their lines as the original edit did', () => {
  // German packages write [GROUND] with \n and everything around it with \r\n.
  const mixed = '[FREETEXT]\r\n\r\n[GROUND]\r\nTAXI:A:20\nCOORD:1:1\nTAXI:B:20\nCOORD:2:2\n\r\n; next\r\n';
  const after = edited(mixed, (tx, doc) => {
    // B moves in front of A, so its lines follow one that ends in \r\n.
    tx.swap(doc, [3, 4], [5, 6]);
  });
  const patch = toPatch(after.doc)!;
  assert.deepEqual(gitApply('EDZZ.ese', latin1(mixed), patch), new Uint8Array(after.doc.toBytes()));
  const { saved, outcomes } = reapply(mixed, patch);
  assert.deepEqual(outcomes, outcomes.map(() => 'applied'));
  assert.equal(saved(), after.saved());
  // A newer file that writes everything with \r\n gets the new lines that way too.
  const windows = mixed.replace(/\r?\n/g, '\r\n');
  assert.equal(reapply(windows, patch).saved(), after.saved().replace(/\r?\n/g, '\r\n'));
});

test('a change that is already in the newer file is recognised', () => {
  const patch = toPatch(edited(BASE, (tx, doc) => tx.set(doc, 7, 'TAXI:C:15')).doc)!;
  const newer = BASE.replace('TAXI:C:20', 'TAXI:C:15');
  const { saved, outcomes } = reapply(newer, patch);
  assert.deepEqual(outcomes, ['already there']);
  assert.equal(saved(), newer);
});

test('a change whose lines were rewritten is reported, not guessed', () => {
  const patch = toPatch(edited(BASE, (tx, doc) => tx.set(doc, 7, 'TAXI:C:15')).doc)!;
  const { saved, outcomes } = reapply(BASE.replace('TAXI:C:20', 'TAXI:C:30'), patch);
  assert.deepEqual(outcomes, ['not found']);
  assert.equal(saved(), BASE.replace('TAXI:C:20', 'TAXI:C:30'));
});

test('a change that fits in two places is left out', () => {
  const twice = 'x\nTAXI:A:20\ny\n';
  const patch = toPatch(edited(twice, (tx, doc) => tx.set(doc, 1, 'TAXI:A:15')).doc)!;
  const newer = `1\n2\n3\n${twice}4\n${twice}`;
  const { saved, outcomes } = reapply(newer, patch);
  assert.deepEqual(outcomes, ['ambiguous']);
  assert.equal(saved(), newer);
});

test('of several places, a change goes to the one that has moved as far as the change next to it', () => {
  const block = 'x\nTAXI:A:20\ny\n1\n2\n';
  const old = `${block}3\n4\n5\n6\n7\nTAXI:B:20\n8\n`;
  const patch = toPatch(edited(old, (tx, doc) => (tx.set(doc, 1, 'TAXI:A:15'), tx.set(doc, 10, 'TAXI:B:15'))).doc)!;
  const { saved, outcomes } = reapply(`${block}new\n${old}`, patch);
  assert.deepEqual(outcomes, ['applied', 'applied']);
  assert.equal(saved(), `${block}new\n${old.replaceAll(':20', ':15')}`);
});

test('a change of a piece that is gone doesn’t land on another one that ends there', () => {
  const [a, b] = ['TAXI:A:20\nCOORD:1:1\nCOORD:2:2\n', 'TAXI:B:20\nCOORD:2:2\nCOORD:3:3\n'];
  const patch = toPatch(edited(a + b, (tx, doc) => tx.set(doc, 4, 'COORD:5:5')).doc)!;
  const { saved, outcomes } = reapply(a, patch);
  assert.deepEqual(outcomes, ['not found']);
  assert.equal(saved(), a);
});

test('two changes that would land on the same line are both left out', () => {
  // Many pieces of a taxiway begin with the same line, and here at the same place. In the newer file only one is left.
  const pieces = 'TAXI:N:20\nCOORD:1:1\nCOORD:2:2\nCOORD:2:3\nCOORD:2:4\nCOORD:2:5\nCOORD:2:6\nTAXI:N:20\nCOORD:1:1\nCOORD:3:3\n';
  const patch = toPatch(edited(pieces, (tx, doc) => (tx.set(doc, 0, 'TAXI:N:15'), tx.set(doc, 7, 'TAXI:N:10'))).doc)!;
  const newer = 'TAXI:N:20\nCOORD:1:1\nCOORD:4:4\n';
  const { saved, outcomes } = reapply(newer, patch);
  assert.deepEqual(outcomes, ['not found', 'not found']);
  assert.equal(saved(), newer);
});

test('the diff shows a moved block as moved, not as a rewritten file', () => {
  const many = Array.from({ length: 400 }, (_, i) => `line ${i}`).join('\n');
  const file = edited(many, (tx, doc) => tx.move(doc, [10, 11], 300));
  const changed = diff(file.doc).flatMap((h) => h.rows.filter((r) => r.kind !== ' '));
  assert.equal(changed.length, 4);
});

test('a patch for a file name with folders and Windows line endings can be read', () => {
  const files = parsePatch(latin1('--- a/Sector/X.ese\r\n+++ b/Sector/X.ese\r\n@@ -1,2 +1,2 @@ TAXI:A\r\n a\r\n-b\r\n+c\r\n'));
  assert.equal(files[0].name, 'X.ese');
  assert.deepEqual(files[0].hunks[0].rows.map((r) => r.kind + r.text), [' a', '-b', '+c']);
});

test('changes saved on an earlier day come back from comparing two files', () => {
  const before = example('EDZZ.ese');
  const then = edited(before, (tx, doc) => {
    const line = (start: string) => doc.order().find((id) => doc.text(id).startsWith(start))!;
    tx.set(doc, line('TAXI:B/G3:'), 'TAXI:B/G3:8:1:G3');
    tx.insertAfter(doc, line('TAXI:B/G1:') - 1, ['TAXI:NEW:20:1', 'COORD:N055.12.00.000:E005.25.00.000', 'COORD:N055.12.01.000:E005.25.00.000', '']);
    tx.remove(doc, [line('TAXI:B/G5:'), line('TAXI:B/G5:') + 1, line('TAXI:B/G5:') + 2]);
  });
  const now = then.doc.toBytes();
  const original = open('EDZZ.ese', before);
  const texts = open('EDZZ.ese', now).doc;
  const places = original.history.run('', (tx) => rewriteAs(tx, original.doc, texts.order().map((id) => texts.text(id))));
  assert.equal(places, 3);
  assert.deepEqual(original.doc.toBytes(), now);
  const patch = toPatch(original.doc)!;
  assert.deepEqual(gitApply('EDZZ.ese', before, patch), now);
  assert.ok(patch.length < 1500, `${patch.length} bytes`);
});

test('a coordinate that stands elsewhere in the file doesn’t pass for a change that is already there', () => {
  const block = (name: string, ...at: string[]) => `TAXI:${name}:15:1\n${at.map((a) => `COORD:${a}\n`).join('')}\n`;
  const file = (c: string) => block('A', '48.1:11', '48.2:11') + block('B', '48.3:11', '48.4:11') + block('C', c, '48.6:11');
  // The end of C was dragged onto the junction at the end of A.
  const patch = toPatch(edited(file('48.5:11'), (tx, doc) => tx.set(doc, 9, 'COORD:48.2:11')).doc)!;
  assert.deepEqual(reapply(file('48.5:11'), patch).outcomes, ['applied']);
  assert.deepEqual(reapply(file('48.2:11'), patch).outcomes, ['already there']);
  // In the next package the end of C is somewhere else, so there is nothing to recognise the change by.
  assert.deepEqual(reapply(file('48.51:11'), patch).outcomes, ['not found']);
});
