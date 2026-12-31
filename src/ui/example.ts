import ese from '../../test/fixtures/example/EDZZ.ese';
import osm from '../../test/fixtures/example/EDZZ.osm';
import sct from '../../test/fixtures/example/EDZZ.sct';
import asr from '../../test/fixtures/example/EDZZ_GND.asr';
import scenario from '../../test/fixtures/example/EDZZ_TWR_26.txt';
import type { FileKind, Found } from './disk/found.ts';

/** The made-up airport from the tests, built into the page. */
export function example(): Found[] {
  const files: [path: string, kind: FileKind, bytes: Uint8Array<ArrayBuffer>][] = [
    ['EDZZ.ese', 'ese', ese],
    ['EDZZ.sct', 'sct', sct],
    ['EDZZ_GND.asr', 'asr', asr],
    ['EDZZ_TWR_26.txt', 'scenario', scenario],
    ['EDZZ.osm', 'osm', osm],
  ];
  return files.map(([path, kind, bytes]) => ({ path, kind, file: new File([bytes], path) }));
}
