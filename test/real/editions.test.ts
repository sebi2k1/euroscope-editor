import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyPatch } from '../../src/core/files/apply.ts';
import { diff } from '../../src/core/files/diff.ts';
import { History } from '../../src/core/files/history.ts';
import { LineDoc, type LineId } from '../../src/core/files/linedoc.ts';
import { parsePatch, toPatch } from '../../src/core/files/patch.ts';
import { EseModel } from '../../src/core/sector/ese-model.ts';
import { files, missing, nameOf, read } from './data.ts';
import { editAtRandom, ESE_EDITS, Random, ROUNDS } from './random-edits.ts';

/** Exported changes, applied to another edition of the same file: the original after other random edits. */

function edited(file: string, seed: number): LineDoc {
  const doc = new LineDoc(nameOf(file), read(file), { sections: true });
  editAtRandom(doc, new EseModel(doc), ESE_EDITS, new Random(seed));
  return doc;
}

for (const file of files.filter((f) => /\.ese$/i.test(f))) {
  test(`changes find their place in another edition of ${nameOf(file)}`, { skip: missing }, (t) => {
    const outcomes: string[] = [];
    let [changed, misplaced] = [0, 0];
    for (let seed = 1; seed <= 4 * ROUNDS; seed++) {
      const [mine, theirs] = [edited(file, seed), edited(file, seed + 1000)];
      const hunks = diff(mine);
      const patch = toPatch(mine, hunks);
      if (!patch) continue;
      const newer = new LineDoc(nameOf(file), theirs.toBytes(), { sections: true });
      const results = new History().run('apply', (tx) => applyPatch(tx, newer, parsePatch(patch)[0]));
      outcomes.push(...results.map((x) => x.outcome));

      const wanted = new Set(hunks.flatMap((h) => h.rows).filter((row) => row.kind === '-').map((row) => row.id));
      const kept = new Set(newer.order().filter((id) => !newer.isEdited(id)));
      // The newer file begins with the lines of the other edition, which still knows their numbers in the original.
      const gone: LineId[] = theirs.order().filter((id, i) => !kept.has(i) && theirs.text(id).trim() !== '');
      changed += gone.length;
      misplaced += gone.filter((id) => !wanted.has(id)).length;
    }
    t.diagnostic([...Map.groupBy(outcomes, (x) => x)].map(([outcome, all]) => `${outcome} ${all.length}`).join(', '));
    // Now and then, a piece stands in the file twice, and the other edition has changed the right one.
    assert.ok(misplaced <= changed / 500, `${misplaced} of ${changed} lines weren’t meant`);
  });
}
