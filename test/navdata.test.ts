import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isScenario } from '../src/core/scenario/read.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('git tracks no nav data except the made-up example', { skip: !existsSync(join(ROOT, '.git')) && 'not a git clone' }, () => {
  const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter((f) => f && existsSync(join(ROOT, f)));
  const suspects = tracked
    .filter((f) => !f.startsWith('test/fixtures/example/'))
    .filter((f) => {
      const byName = /\.(ese|sct2?|asr|rwy|prf|patch|diff|zip|7z)$|GRpluginMaps|^(testdata|private)\//i.test(f);
      const text = readFileSync(join(ROOT, f), 'latin1');
      // Tests hold a few positions. A renamed sector file holds thousands.
      const positions = text.match(/[NS]\d{3}\.\d\d\.\d\d\.\d{3}/g)?.length ?? 0;
      // Scenarios are plain text files, and tests hold single lines of the example.
      const planes = text.match(/^@\w:\w+:\d{4}:/gm)?.length ?? 0;
      return byName || positions > 100 || planes > 2 || (!/\.tsx?$/.test(f) && isScenario(text));
    });
  assert.deepEqual(suspects, []);
});
