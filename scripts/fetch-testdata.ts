import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Downloads public files into testdata/, which git ignores, for `npm run test:real`.
 *
 * Each repository is pinned to a commit, so that the tests mean the same next year. Only the files the
 * app can open are downloaded. Files that aren't public go into private/, never into this list.
 */
const FILES = ['*.ese', '*.sct', '*.asr', '*.prf', 'GRpluginMaps*.txt', 'GRpluginStands.txt', 'TopSkyMaps.txt', 'TopSkySettings.txt', 'TopSkySymbols.txt', '[Ss]ymbology*.txt', 'SYMBOLOGY*.txt'];
const SOURCES: [repository: string, commit: string, files?: string[]][] = [
  ['philsjh/vateir-sector-file', '5f8df5b8c6711b567cc6ea4d39de700039a8e286'],
  ['tokyo-es-team/tokyo-es', '3f213233c15f39bfb120101ee03a4ec7c3da3bf4'],
  ['vatme/uae', '5d271bab286cba5b5a3c9eb31c4bfdecb4bdf23a'],
  ['vatsimhk/hong-kong-sector-package', '139a5842abcc75a4cb9c1eef58d1368d159dbaaa'],
  ['winnipegfir/zwg-enhanced-sector-file', 'b723bc76931ef38a7c6afe23f6beeb7692f462f3'],
  ['VATGER-Nav/edgg-package', 'a63270ee01ae78a55392ed490db39e1cf481a855'],
  ['VATGER-Nav/edww-package', '45e84ea2d16bade2529f0b5d157ac859e97bb022'],
  ['Vatsim-Scandinavia/esaa-sectorfile', '9baf2aad076cb0d6a5277f901358e47fe268efba'],
  // Scenarios for the simulator, EuroScope's tables of points and airways to fly them with, and the stands and aircraft types of Ground Radar.
  [
    'Vatsim-Scandinavia/ekdk-sectorfiles',
    '1616545da937fb6172c966236dbdeece5a17e61a',
    ['/Sweatbox/**/*.txt', ...['isec.txt', 'airway.txt'].map((name) => `/EKDK/NavData/${name}`), ...['GRpluginStands.txt', 'GRpluginOperatorInfo.txt', 'ICAO_Aircraft.json'].map((name) => `/EKDK/Plugins/GRplugin/${name}`)],
  ],
  ['N28888/sweatbox-files', 'cbf9c4cf7870fbcd4eca30e7ade6de7b196893af', ['*.txt']],
  ['Kaskobiii/saaman', '0e01baf7b2e3819288baffd7ca7956cedc32b49f', ['/scenarios/*.txt']],
  ['StevePirateX/atc-scenarios', '94decff0e818e6259b1bc134ba19b857a69011c9', ['*.txt']],
  // The wake turbulence categories of all types.
  ['TheT-Phil/TorontoFiles', '112fcf9f3ed7902b6e41709c308c6337b2075c44', ['/navdata/ICAO_Aircraft.txt']],
  // Airports out of OpenStreetMap (© OpenStreetMap contributors, ODbL): what Overpass answers, in its two ways,
  // what the site exports, and GeoJSON from overpass turbo.
  ['sariserhan/skyward', 'd8a076d52fc09cb93cdbdf493bcb5600a1690a06', ['/web/data/osm/DXB.json', '/web/data/osm/FRA.json', '/web/data/osm/HND.json']],
  ['ObiOnuorah-hub/schiphol', 'fc83a435cd94a808c1cb63d3ab6446ed9b9e4782', ['/Plugins/ATCSim/Data/OSM/EHRD.json', '/Plugins/ATCSim/Data/OSM/EHBK.json']],
  ['SilvioGiancola/OSMReader', '58243236a331c00d1c82d34c153df4c5c1adbe81', ['/OSM/Dammam.osm']],
  ['geo-yuheng/Yuheng', '36eacd9eb7306b3a695ac5405d94736389faa386', ['/tests/assets/osm/extract_osmwebsite_bbox_daxingjichang.osm']],
  ['rokafpilot/smartbrief', '86ebe189612304efc1e3c80d85bd2c09a578f9ab', ['/geojson/LHBP_BUD_export.geojson', '/geojson/LPPT_LIS_export.geojson']],
];

for (const [repository, commit, files = FILES] of SOURCES) {
  const dir = fileURLToPath(new URL(`../testdata/${repository.split('/')[1]}`, import.meta.url));
  mkdirSync(dir, { recursive: true });
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, stdio: 'inherit' });
  git('init', '-q');
  const read = (...args: string[]) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' }).stdout.trim();
  const complete = read('rev-parse', '-q', '--verify', 'HEAD') === commit && read('sparse-checkout', 'list') === files.join('\n');
  if (!complete) {
    console.log(`${repository} …`);
    git('config', 'remote.origin.url', `https://github.com/${repository}`);
    git('config', 'core.autocrlf', 'false');
    git('sparse-checkout', 'set', '--no-cone', ...files);
    git('fetch', '-q', '--depth=1', '--filter=blob:none', 'origin', commit);
    git('-c', 'advice.detachedHead=false', 'checkout', '-q', commit);
  }
}
console.log('testdata/ is complete. Now `npm run test:real`.');
