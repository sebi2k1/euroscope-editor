import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { applyPatch } from '../../src/core/files/apply.ts';
import { rewriteAs } from '../../src/core/files/compare.ts';
import { diff } from '../../src/core/files/diff.ts';
import { History } from '../../src/core/files/history.ts';
import { LineDoc } from '../../src/core/files/linedoc.ts';
import { parsePatch, toPatch } from '../../src/core/files/patch.ts';
import { EseModel } from '../../src/core/sector/ese-model.ts';
import { SctModel } from '../../src/core/sector/sct-model.ts';
import { files, missing, nameOf, read } from './data.ts';
import { type Edit, editAtRandom, ESE_EDITS, Random, ROUNDS, SCT_EDITS } from './random-edits.ts';

/**
 * Random editing sessions on real files. After each session:
 * - the saved file reads back as exactly what the app shows,
 * - no line differs that no edit touched,
 * - git, given the original and the exported changes, makes the saved file byte for byte,
 * - applying the changes to a fresh copy and comparing with the original lead to the same file,
 * - undo leads back to the original bytes.
 */

let dir: string;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'ese-real-'));
});
after(() => rmSync(dir, { recursive: true }));

/** What the app shows, without the line numbers. */
const shown = (m: EseModel | SctModel): string =>
  JSON.stringify(
    m instanceof EseModel ? [m.pieces, m.labels] : [m.regions, m.segments('GEO'), m.labels, m.runways, m.defines],
    (key, value) => (key === 'id' || key === 'line' || key === 'nameLine' ? undefined : value),
  );

const same = (a: Uint8Array, b: Uint8Array, what: string) => assert.ok(Buffer.compare(a, b) === 0, what);
const withoutLastBreaks = (b: Uint8Array) => b.subarray(0, b.findLastIndex((v) => v !== 10 && v !== 13) + 1);

function session<M extends EseModel | SctModel>(file: string, open: (doc: LineDoc) => M, edits: Record<string, Edit<M>>, seed: number, used: Map<string, number>): void {
  const bytes = read(file);
  const name = nameOf(file);
  const what = `${file}, session ${seed}`;
  const doc = new LineDoc(name, bytes, { sections: true });
  const model = open(doc);
  const { history, touched } = editAtRandom(doc, model, edits, new Random(seed), used);
  const saved = doc.toBytes();
  assert.equal(shown(open(new LineDoc(name, saved, { sections: true }))), shown(model), `${what}: the saved file shows something else`);

  const hunks = diff(doc);
  const unexpected = hunks.flatMap((h) => h.rows).find((row) => row.kind === '-' && !touched.has(row.id));
  assert.ok(!unexpected || unexpected.id === doc.originalCount - 1, `${what}: line ${unexpected && unexpected.id + 1} changed by itself`);

  const patch = toPatch(doc, hunks);
  if (!patch) {
    // Some of these files have neither a network nor labels.
    assert.equal(touched.size, 0, what);
    return same(saved, bytes, what);
  }
  writeFileSync(join(dir, name), bytes);
  writeFileSync(join(dir, `${name}.patch`), patch);
  execFileSync('git', ['-c', 'core.autocrlf=false', 'apply', '--whitespace=nowarn', `${name}.patch`], { cwd: dir, env: { ...process.env, GIT_CEILING_DIRECTORIES: tmpdir() } });
  same(readFileSync(join(dir, name)), saved, `${what}: git makes another file`);

  const fresh = new LineDoc(name, bytes, { sections: true });
  const results = new History().run('apply', (tx) => applyPatch(tx, fresh, parsePatch(patch)[0]));
  assert.deepEqual(results.filter((x) => x.outcome !== 'applied').map((x) => [x.outcome, ...x.hunk.rows.map((row) => row.kind + row.text)]), [], what);
  // Only line breaks at the very end of the file can differ, when the original has none there.
  same(withoutLastBreaks(fresh.toBytes()), withoutLastBreaks(saved), `${what}: applying the changes makes another file`);

  const compared = new LineDoc(name, bytes, { sections: true });
  const now = new LineDoc(name, saved, { sections: true });
  const lines = (d: LineDoc) => d.order().map((id) => d.text(id));
  new History().run('compare', (tx) => rewriteAs(tx, compared, lines(now)));
  assert.ok(lines(compared).join('\n') === lines(now).join('\n'), `${what}: comparing with the original makes another file`);

  while (history.undo());
  same(doc.toBytes(), bytes, `${what}: undo doesn’t lead back`);
  assert.equal(shown(open(doc)), shown(model), `${what}: the app shows something else after undo`);
}

for (const file of files.filter((f) => /\.(ese|sct)$/i.test(f))) {
  test(`random edits on ${nameOf(file)}`, { skip: missing }, (t) => {
    const used = new Map<string, number>();
    const isEse = /\.ese$/i.test(file);
    for (let seed = 1; seed <= (isEse ? 8 : 2) * ROUNDS; seed++) {
      if (isEse) session(file, (d) => new EseModel(d), ESE_EDITS, seed, used);
      else session(file, (d) => new SctModel(d), SCT_EDITS, seed, used);
    }
    t.diagnostic([...used].map(([kind, n]) => `${kind} ${n}`).join(', '));
  });
}
