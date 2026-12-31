import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isOsm } from '../../src/core/osm/read.ts';
import { isScenario } from '../../src/core/scenario/read.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
/** What the app opens in a package folder. */
const OPENS = /\.(ese|sct|asr|prf)$|(GRpluginMaps|Symbology)[^/]*\.txt$|TopSky(Maps|Settings|Symbols)\.txt$/i;

/**
 * Real files on this computer: public ones from `npm run testdata`, and whatever you put into private/.
 * Neither folder is ever committed.
 */
const all: string[] = ['testdata', 'private'].flatMap((dir) =>
  !existsSync(join(ROOT, dir))
    ? []
    : readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' })
        .map((path) => `${dir}/${path.replaceAll('\\', '/')}`)
        .filter((path) => !path.includes('/.git/') && statSync(join(ROOT, path)).isFile())
        .sort(),
);
export const files = all.filter((path) => OPENS.test(path));
/** Files with this name in a folder. */
export const named = (name: string, folder: string): string[] => all.filter((path) => path.startsWith(folder) && path.toLowerCase().endsWith(`/${name}`));

export const read = (path: string): Uint8Array => new Uint8Array(readFileSync(join(ROOT, path)));
/** Scenarios for the simulator have no name of their own, so their beginning decides. */
export const scenarios = all.filter((path) => /\.txt$/i.test(path) && !OPENS.test(path) && isScenario(new TextDecoder('latin1').decode(read(path).subarray(0, 4096))));
/** Airports out of OpenStreetMap, whatever the files are called. */
export const maps = all.filter((path) => /\.(osm|json|geojson)$/i.test(path) && isOsm(new TextDecoder().decode(read(path).subarray(0, 4096))));
export const nameOf = (path: string): string => path.split('/').pop()!;
export const missing = files.length === 0 && 'no real files here, run `npm run testdata` first';
