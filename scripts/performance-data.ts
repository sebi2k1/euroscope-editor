import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parsePerformance } from '../src/core/scenario/performance.ts';

/**
 * Writes `src/core/scenario/performance-data.ts`: how fast aircraft fly, as VATSIM's public table for EuroScope says. Run it
 * by hand to take over a newer version of the table.
 */
const COMMIT = '6dcc431a07e41a83450ac72a0f141b8a8f29b9e1';
const SOURCE = 'vatsimnetwork/euroscope-performance-data';

const get = async (file: string): Promise<string> => {
  const answer = await fetch(`https://raw.githubusercontent.com/${SOURCE}/${COMMIT}/${file}`);
  if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
  return (await answer.text()).replaceAll('\r', '');
};

const LEVELS = [30, 50, 100, 150, 200, 250, 300, 350, 400];
const types = [...parsePerformance(await get('AircraftPerformance.txt'))].sort(([a], [b]) => (a < b ? -1 : 1));
const text = types.map(([type, rows]) => {
  if (rows.some((r, i) => r.level !== LEVELS[i])) throw new Error(`${type} has other levels than before`);
  return `${type} ${rows.map((r) => [r.climb, r.cruise, r.descent, r.up, r.down].join(' ')).join(',')}`;
});

const licence = (await get('LICENSE')).trim().split('\n').map((l) => ` * ${l}`.trimEnd());
writeFileSync(
  fileURLToPath(new URL('../src/core/scenario/performance-data.ts', import.meta.url)),
  `/**
 * How fast aircraft fly, from https://github.com/${SOURCE} at commit ${COMMIT.slice(0, 7)}.
 * Written by \`scripts/performance-data.ts\`. Its format is described in \`performance.ts\`.
 *
${licence.join('\n')}
 */
export const PERFORMANCE = \`
${text.join('\n')}
\`;
`,
);
console.log(`${text.length} types, ${Math.round(text.join('\n').length / 1024)} kB`);
