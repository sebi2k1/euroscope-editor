import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Locator } from 'playwright-core';
import { find, newPage, now, openFolder, save, setField, settle, start, type Session } from '../browser/browser.ts';
import { picker } from '../browser/traffic.ts';
import { changedLines, textOf } from '../helpers.ts';
import { files, missing, nameOf, read, scenarios } from './data.ts';
import { packageFiles, playReal } from './playing.ts';

/** Every real package, opened as a folder in a real browser, and the scenarios that belong to one. */

let session: Session;
before(async () => {
  session = await start();
});
after(() => session.close());

const packages = Map.groupBy(files, (f) => f.split('/').slice(0, 2).join('/'));

for (const [name, paths] of packages) {
  test(`${name} opens, saves one changed line and shows its screens`, { skip: missing }, async (t) => {
    const { page, errors, requests } = await newPage(session);
    const inside = Object.fromEntries(paths.map((path) => [path.slice(name.length + 1) || path, read(path)]));
    await openFolder(page, inside);
    await settle(page);

    // One speed is changed in the form and saved. Nothing else in the file may move.
    const ese = Object.keys(inside).find((f) => /\.ese$/i.test(f) && /^TAXI:[^:]+:\d+/m.test(textOf(inside[f])));
    if (ese) {
      const piece = /^TAXI:([^:\r\n]+):\d+/m.exec(textOf(inside[ese]))![1];
      await find(page, piece, piece);
      await setField(page, 'Maximum speed (kt)', '33');
      await save(page);
      const changes = changedLines(textOf(inside[ese]), await now(page, ese));
      assert.equal(changes.length, 2, changes.join('\n'));
      assert.equal(changes[1].slice(1), changes[0].slice(1).replace(/^(TAXI:[^:]*:)\d*/, '$133'));
    }

    const choices = async (box: Locator) => ((await box.isVisible()) ? await box.locator('option').evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value)) : []);
    const airport = page.locator('.picker-field.airport select');
    const airports = await choices(airport);
    for (const code of airports.slice(0, 10)) {
      await airport.selectOption(code);
      await settle(page);
    }
    const screen = page.locator('.picker-field.screens select');
    const screens = await choices(screen);
    for (const path of screens.filter((s) => /GND|GMC|SMR|TWR/i.test(s)).slice(0, 10)) {
      await screen.selectOption(path);
      await settle(page);
    }
    assert.deepEqual([errors, requests], [[], []]);
    t.diagnostic(`${paths.length} files, ${airports.length} airports, ${Math.max(0, screens.length - 1)} screens${ese ? ', one line changed and saved' : ''}`);
    await page.context().close();
  });
}

const own = scenarios.filter((path) => path.startsWith('private/'));
const parts = Object.values(packageFiles('private/')).filter((path) => path !== undefined);

test('scenarios play with their package as they do without the app', { skip: (own.length === 0 || !parts.some((path) => /\.ese$/i.test(path))) && 'no package with scenarios in private/' }, async (t) => {
  const { page, errors, requests } = await newPage(session);
  await openFolder(page, Object.fromEntries([...parts, ...own].map((path) => [path, read(path)])));
  const rows = (list: string) => page.locator(`.window.right .list.${list} button`);
  const cells = (list: string) => rows(list).evaluateAll((all) => all.map((row) => [...row.querySelectorAll('span')].map((s) => s.textContent.trim())));
  const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  for (const path of own) {
    await picker(page).selectOption(path);
    await page.getByRole('tab', { name: 'Sequence' }).click();
    await settle(page);
    const { arrivals, takeOffs, movers } = playReal(path);
    const landing = [...arrivals.values()].flat().map(({ plane, at, gap }) => [clock(at), plane.callsign, gap?.miles?.toFixed(gap.miles < 9.95 ? 1 : 0) ?? (gap ? '–' : '')]);
    const byName = (list: string[][]) => list.sort((a, b) => a[1].localeCompare(b[1]));
    assert.deepEqual(byName((await cells('landings')).map(([at, callsign, , miles]) => [at, callsign, miles.replace(/ < .*/, '')])), byName(landing), nameOf(path));
    const leaving = movers.filter((m) => takeOffs.has(m.plane.id)).map(({ plane, runway }) => [clock(takeOffs.get(plane.id)!), plane.callsign, runway!]);
    const shown = (await cells('leaving')).filter(([at]) => at !== '');
    assert.deepEqual(byName(shown.map(([at, callsign, , runway]) => [at, callsign, runway])), byName(leaving), nameOf(path));
    // A click on any of them goes to its moment.
    for (const list of ['landings', 'leaving']) for (const row of await rows(list).filter({ visible: true }).all()) await row.click();
    await settle(page);
    t.diagnostic(`${nameOf(path)}: ${landing.length} arrivals, ${leaving.length} departures`);
  }
  assert.deepEqual([errors, requests], [[], []]);
  await page.context().close();
});
