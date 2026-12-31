import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isOnEarth } from '../../src/core/geo/coords.ts';
import { parsePluginMaps } from '../../src/core/plugins/read-maps.ts';
import { parsePluginColors } from '../../src/core/plugins/settings.ts';
import { open, openSct, textOf } from '../helpers.ts';
import { files, missing, read } from './data.ts';

/** Kinds of lines that aren't drawn. The page says so and names them. */
const LEFT_OUT = /^(RWY_|SCTFILEDATA:SECTOR)|^(COORD|LINE|SYMBOL|TEXT) with an unknown point$/;

const folder = (path: string) => path.slice(0, path.lastIndexOf('/'));

for (const [plugin, maps] of Object.entries({ TopSky: files.filter((f) => /TopSkyMaps\.txt$/i.test(f)), 'Ground Radar': files.filter((f) => /GRpluginMaps[^/]*\.txt$/i.test(f)) })) {
  test(`maps of ${plugin} hold every map, line, area, symbol and text of their files`, { skip: missing || (maps.length === 0 && 'none here') }, (t) => {
    for (const file of maps) {
      const text = textOf(read(file));
      const count = (start: string) => text.match(new RegExp(String.raw`^\s*${start}`, 'gim'))?.length ?? 0;
      const sector = files.find((f) => /\.sct$/i.test(f) && f.split('/')[1] === file.split('/')[1]);
      const sct = sector ? openSct(read(sector)).model : undefined;
      const beside = (name: string) => files.filter((f) => f === `${folder(file)}/TopSky${name}.txt`).map((f) => open(f, read(f)).doc)[0];
      const [settings, symbols] = [beside('Settings'), beside('Symbols')];
      const found = parsePluginMaps(open(file, read(file)).doc, sct?.pointOrThreshold, {
        colors: settings && parsePluginColors(settings),
        symbols: symbols && parsePluginMaps(symbols).symbols,
        variation: sct?.variation,
      });
      const left = (what: string) => found.skipped.get(what) ?? 0;
      const shapes = found.maps.flatMap((m) => m.shapes);
      const kinds = Map.groupBy(shapes, (s) => s.t);
      assert.equal(found.maps.length, count('MAP:'), file);
      assert.equal((kinds.get('symbol')?.length ?? 0) + left('SYMBOL with an unknown point'), count(String.raw`SYMBOL(/\w+)?:`), file);
      assert.ok((kinds.get('text')?.length ?? 0) + left('TEXT with an unknown point') >= count(String.raw`TEXT(/\w+)?:`), file);
      // An area is left out if none of its places is known.
      const drawn = count(String.raw`(LINE:|COORDLINE|COORDPOLY|RWY_AREA|COORDTYPE:(?!\w+:NONE))`);
      const lost = drawn - (kinds.get('area')?.length ?? 0) - left('LINE with an unknown point');
      assert.ok(lost >= 0 && lost <= left('COORD with an unknown point') + [...found.skipped].reduce((n, [what, k]) => n + (what.startsWith('COORD_') ? k : 0), 0), `${file}: ${lost} areas`);
      for (const s of shapes) for (const p of s.t === 'area' ? s.pts : s.t === 'sector' ? [] : [s.at]) assert.ok(isOnEarth(p), file);
      // Without the sector file, lines that begin at one of its points can't be worked out either.
      const strange = [...found.skipped.keys()].filter((what) => !LEFT_OUT.test(what) && !(what.startsWith('COORD_') && !sct));
      assert.deepEqual(strange, [], file);
      t.diagnostic(`${file.split('/').slice(1).join('/')}: ${found.maps.length} maps, ${shapes.length} items, ${[...found.skipped.values()].reduce((a, b) => a + b, 0)} left out${sct ? '' : ' without a sector file'}`);
    }
  });
}
