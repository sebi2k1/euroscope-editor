import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import type { Page, Request } from 'playwright-core';
import type { LatLon } from '../../src/core/geo/coords.ts';
import { formatCoord } from '../../src/core/geo/notation.ts';
import type { OsmKind } from '../../src/core/osm/items.ts';
import { parseOsm } from '../../src/core/osm/read.ts';
import { OVERPASS } from '../../src/core/osm/request.ts';
import { example, latin1 } from '../helpers.ts';
import { between, click, coordsOf, countAt, drop, ESE, ese, exampleShown, FILES, folderOnDisk, newPage, now, opened, openFolder, openMenu, pixel, save, SCT, sct, type Session, setField, settle, start } from './browser.ts';

/** The layer from OpenStreetMap: opening it, going through what differs, and taking it over. */

const OSM = 'EDZZ/EDZZ.osm';
const DATA = example('EDZZ.osm');
const ALL = { ...FILES, [OSM]: DATA };
const { items } = parseOsm(new TextDecoder().decode(DATA));
const itemOf = (kind: OsmKind, ref: string) => items.find((i) => i.kind === kind && i.ref === ref)!;
const lastOf = <T,>(all: readonly T[]) => all[all.length - 1];
const middle = (pts: readonly LatLon[]): LatLon => ({ lat: pts.reduce((n, p) => n + p.lat, 0) / pts.length, lon: pts.reduce((n, p) => n + p.lon, 0) / pts.length });

let session: Session;
let dir: string;
/** The answer of the real server, and one that links are led to instead. */
const ANSWER = { contentType: 'application/osm3s+xml', headers: { 'access-control-allow-origin': '*' }, body: Buffer.from(DATA) };
const linked: IncomingMessage[] = [];
const server = createServer((req, res) => (linked.push(req), res.writeHead(200, { 'content-type': 'application/osm3s+xml' }).end(DATA)));
before(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  session = await start();
  dir = await folderOnDisk();
});
after(async () => {
  await session.close();
  server.closeAllConnections();
  server.close();
  rmSync(dir, { recursive: true });
});

const credit = (page: Page) => page.getByRole('link', { name: '© OpenStreetMap contributors' });
const layer = (page: Page) => page.getByRole('checkbox', { name: 'OpenStreetMap on the map' });

/** The list of differences: each group with its rows, as one reads them. */
const list = (page: Page) =>
  page.locator('.window.right details').evaluateAll((groups) => {
    const read = (e: Element) => e.textContent!.replace(/\s+/g, ' ').trim();
    return Object.fromEntries(groups.map((g) => [read(g.querySelector('.name')!), [...g.querySelectorAll('.finding')].map(read)]));
  });
const row = (page: Page, name: string) => page.locator('.findings li', { hasText: name });

const DIFFERENT = {
  'Only in OpenStreetMap': ['Taxiway C145 m', 'Stand 9', 'Stand 10', 'Holding point A3'],
  Elsewhere: ['Stand G514.0 m'],
  'Other name': ['Taxiway B2 → C108 m'],
  'Only in the network': ['Stand G8'],
};

test('one click gets the data of the airport, also from disk, and the page asks for nothing else', async () => {
  const context = await session.browser.newContext({ viewport: { width: 1440, height: 860 } });
  const page = await context.newPage();
  const asked: Request[] = [];
  const sent = Promise.withResolvers<void>();
  // Stands in for the real server, which tests leave alone. What the content policy forbids doesn't get this far.
  await context.route(/^https:/, async (route) => {
    asked.push(route.request());
    await sent.promise;
    await route.fulfill(ANSWER);
  });
  await page.goto(pathToFileURL(join(dir, 'editor.html')).href);
  await drop(page, join(dir, 'EDZZ'));
  await exampleShown(page);
  assert.equal(await page.getByRole('tab', { name: 'OSM' }).count(), 0, 'nothing to compare with yet');
  assert.equal(asked.length, 0, 'it waits to be told');

  const get = page.getByRole('button', { name: 'Get EDZZ from OpenStreetMap' });
  await get.click();
  await page.locator('[aria-busy]').waitFor();
  await get.click({ force: true });
  await page.locator('.map').focus();
  await page.keyboard.press('o');
  sent.resolve();
  await page.getByRole('tab', { name: 'OSM', selected: true }).waitFor();
  assert.deepEqual(await list(page), DIFFERENT);
  assert.ok(await layer(page).isChecked());
  assert.equal(asked.length, 1, 'once is enough while it is on its way');
  const url = new URL(asked[0].url());
  assert.equal(url.origin + url.pathname, OVERPASS);
  assert.match(url.searchParams.get('data')!, /^\[out:xml\]\[timeout:60\]\[bbox:55\.\d{3},5\.\d{3},55\.\d{3},5\.\d{3}\];/, 'the place, and nothing else');
  assert.deepEqual([asked[0].method(), asked[0].postData(), (await asked[0].allHeaders()).referer], ['GET', null, undefined]);

  assert.deepEqual([await credit(page).getAttribute('href'), await credit(page).getAttribute('rel')], ['https://www.openstreetmap.org/copyright', 'noreferrer noopener']);
  await page.locator('.map').focus();
  await page.keyboard.press('o');
  assert.equal(await credit(page).count(), 0);
  const other = (address: string) => page.evaluate((a) => fetch(a).then(() => 'sent', () => 'blocked'), address);
  assert.deepEqual([await other('https://example.com/'), await other(new URL('/', OVERPASS).href)], ['blocked', 'blocked']);
  assert.equal(asked.length, 1);
  await context.close();
});

test('the O key gets it too, a second try is made, and other work goes on in the meantime', async () => {
  const { page, errors } = await opened(session);
  let count = 0;
  let sent = Promise.withResolvers<void>();
  await page.route(`${OVERPASS}**`, async (route) => {
    count++;
    // Servers that are out of order often say so with a page that looks like an answer.
    if (count === 1) return route.fulfill({ ...ANSWER, contentType: 'text/html', body: '<html><body>runtime error: open64: 2 No such file or directory</body></html>' });
    await sent.promise;
    await route.fulfill(ANSWER);
  });
  await page.keyboard.press('o');
  await click(page, coordsOf(ese, 'TAXI:B/G5:10:1:G5')[0]);
  await page.getByLabel('Name', { exact: true }).waitFor();
  sent.resolve();
  await page.getByText('EDZZ from OpenStreetMap is on the map.').waitFor();
  assert.ok(await page.getByRole('tab', { name: 'Edit', selected: true }).isVisible(), 'the form stays open');
  assert.equal(count, 2);
  // The newer one takes the place of the one before.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'OpenStreetMap, show the list' }).click();
  sent = Promise.withResolvers<void>();
  await page.getByRole('button', { name: 'Get EDZZ from OpenStreetMap' }).click();
  await page.getByRole('tab', { name: 'Route' }).click();
  sent.resolve();
  await page.getByText('EDZZ from OpenStreetMap is on the map.').waitFor();
  assert.ok(await page.getByRole('tab', { name: 'Route', selected: true }).isVisible(), 'so does what was opened since');
  assert.equal(count, 3);
  await page.getByRole('tab', { name: 'OSM' }).click();
  assert.deepEqual(await list(page), DIFFERENT);
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('a busy server is asked again when it says so', async () => {
  const { page } = await opened(session);
  const times: number[] = [];
  const headers = { ...ANSWER.headers, 'access-control-expose-headers': 'Retry-After', 'retry-after': '1' };
  await page.route(`${OVERPASS}**`, (route) => (times.push(Date.now()), route.fulfill(times.length < 3 ? { status: 504, headers, contentType: 'text/html', body: 'too busy' } : ANSWER)));
  await page.getByRole('button', { name: 'Get EDZZ from OpenStreetMap' }).click();
  await page.getByText('OpenStreetMap’s server is busy. Asking again in 1 s.').waitFor();
  assert.ok(await page.locator('[aria-busy]').isVisible());
  await page.getByRole('tab', { name: 'OSM', selected: true }).waitFor();
  assert.deepEqual(await list(page), DIFFERENT);
  assert.equal(await page.getByRole('status').count(), 0, 'it isn’t busy any more');
  assert.equal(times.length, 3);
  assert.ok(times.every((t, i) => i === 0 || t - times[i - 1] >= 1000), 'not before it wants to be asked');

  // A mistake that is made while the page waits stays to be read.
  times.length = 0;
  await page.getByRole('button', { name: 'OpenStreetMap, show the list' }).click();
  await page.getByRole('button', { name: 'Get EDZZ from OpenStreetMap' }).click();
  await page.getByText('OpenStreetMap’s server is busy. Asking again in 1 s.').waitFor();
  await click(page, coordsOf(ese, 'TAXI:B/G5:10:1:G5')[0]);
  await setField(page, 'Maximum speed (kt)', 'fast');
  await page.getByRole('alert').waitFor();
  while (times.length < 2) await page.waitForTimeout(50);
  await settle(page);
  assert.ok(await page.getByRole('alert').isVisible());
  await page.getByText('EDZZ from OpenStreetMap is on the map.').waitFor();
  await page.context().close();
});

test('if the server doesn’t answer, a link leads to the same data as a file', async () => {
  const { page } = await opened(session);
  let count = 0;
  await page.route(`${OVERPASS}**`, (route) => (count++, route.abort()));
  const get = page.getByRole('button', { name: 'Get EDZZ from OpenStreetMap' });
  await get.click();
  await page.getByText('OpenStreetMap’s server doesn’t answer.').waitFor();
  assert.equal(count, 2);
  const link = page.getByRole('link', { name: 'Download EDZZ as a file' });
  assert.ok((await link.getAttribute('href'))!.startsWith(`${OVERPASS}?data=`));
  await link.evaluate((a, origin) => ((a as HTMLAnchorElement).href = `${origin}/api/interpreter?data=x`), `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  const [file] = await Promise.all([page.waitForEvent('download'), link.click()]);
  assert.equal(file.suggestedFilename(), 'interpreter');
  assert.deepEqual([linked.length, linked[0].headers.referer, linked[0].headers.origin], [1, undefined, undefined], 'the server isn’t told where the link was');

  await file.saveAs(join(dir, 'interpreter'));
  await drop(page, join(dir, 'interpreter'));
  await page.getByRole('tab', { name: 'OSM', selected: true }).waitFor();
  assert.deepEqual(await list(page), DIFFERENT);
  const again = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Retry-After' };
  for (const [answer, said] of [
    [{ status: 429, body: 'busy' }, 'OpenStreetMap’s server is busy. Try again in a minute.'],
    [{ status: 504, body: 'busy', headers: { ...again, 'retry-after': '600' } }, 'OpenStreetMap’s server is busy. Try again in a minute.'],
    [{ body: '<?xml version="1.0"?><osm version="0.6"><remark> runtime error: Query timed out </remark></osm>' }, 'EDZZ from OpenStreetMap is incomplete, because the server gave up. Get it once more.'],
  ] as const) {
    count = 0;
    await page.route(`${OVERPASS}**`, (route) => (count++, route.fulfill({ ...ANSWER, ...answer })));
    if (!(await get.isVisible())) await page.getByRole('button', { name: 'OpenStreetMap, show the list' }).click();
    await get.click();
    await page.getByText(said).waitFor();
    assert.equal(count, 1, 'the server is left alone then');
  }
  assert.deepEqual(await list(page), DIFFERENT, 'what is there stays');
  await page.context().close();
});

test('what is missing is added, a stand is moved, a taxiway renamed, and undo brings every byte back', async () => {
  const { page, errors, requests } = await opened(session, ALL);
  assert.equal(await credit(page).count(), 0, 'the layer is off at first');
  await page.getByRole('tab', { name: 'OSM' }).click();
  await credit(page).waitFor();
  assert.deepEqual(await list(page), DIFFERENT);

  await row(page, 'Taxiway C').getByRole('button', { name: 'Add' }).click();
  // The next click finds the next row, because the list stays.
  await row(page, 'Stand 9').getByRole('button', { name: 'Add' }).click();
  assert.deepEqual((await list(page))['Only in OpenStreetMap'], ['Stand 10', 'Holding point A3']);
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await page.getByRole('button', { name: 'Rename' }).click();
  assert.deepEqual(await list(page), { 'Only in OpenStreetMap': ['Stand 10', 'Holding point A3'], 'Only in the network': ['Stand G8'] });
  await page.getByRole('button', { name: 'Add all 2' }).click();
  assert.deepEqual(await list(page), { 'Only in the network': ['Stand G8'] });
  await save(page);

  const text = await now(page, ESE);
  const [nine, five] = [coordsOf(text, 'TAXI:C/G9:10:1:G9'), coordsOf(text, 'TAXI:B/G5:10:1:G5')];
  const same = (a: LatLon, b: LatLon) => [formatCoord(a.lat, 'lat'), formatCoord(a.lon, 'lon')].join() === [formatCoord(b.lat, 'lat'), formatCoord(b.lon, 'lon')].join();
  assert.ok(same(lastOf(nine), lastOf(itemOf('stand', '9').pts)));
  assert.ok(same(lastOf(five), lastOf(itemOf('stand', '5').pts)));
  assert.equal(countAt(text, nine[0]), 3, 'the stand starts where two pieces of the new taxiway meet');
  assert.ok(!text.includes('TAXI:B2:') && text.includes('TAXI:A3:15:1:A3_CAT2'));
  // Of the old lines, only those of the renamed, moved and split pieces are gone.
  const left = text.split('\r\n');
  const gone = ese.split('\r\n').filter((l) => !left.includes(l));
  assert.deepEqual(gone, ['TAXI:B2:15:1', `COORD:${ese.split('TAXI:B/G5:10:1:G5\r\n')[1].split('\r\n')[1].slice(6)}`]);

  for (let i = 0; i < 5; i++) await page.keyboard.press('Control+z');
  await save(page);
  assert.equal(await now(page, ESE), ese);
  assert.deepEqual([errors, requests], [[], []]);
  await page.context().close();
});

test('its objects are chosen on the map and become regions, lines and texts', async () => {
  const { page, errors } = await opened(session, ALL);
  const hangar = itemOf('building', 'Hangar 1');
  await page.keyboard.press('o');
  await click(page, middle(hangar.pts));
  await page.locator('.heading', { hasText: 'Hangar 1' }).waitFor();
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  assert.ok(await page.locator('[aria-label="Add to the ground network"][aria-disabled]').isVisible(), 'a building is no taxiway');
  await button('Add as region').click();
  await page.locator('.heading', { hasText: 'Region · 4 corners' }).waitFor();
  // The name field has the keyboard, but nothing was typed. So undo means the region.
  await page.keyboard.press('Control+z');
  await page.getByText('Undone: Add Building Hangar 1 as region').waitFor();
  await page.keyboard.press('Control+y');
  await settle(page);

  // Several at once. What lies under a click with Shift only counts if it can be added.
  const [nine, ten] = [itemOf('stand', '9').pts, itemOf('stand', '10').pts];
  await page.mouse.move(...(await pixel(page, nine[1])));
  await page.mouse.wheel(0, -500);
  await click(page, between(nine[0], nine[1], 0.6));
  await page.keyboard.down('Shift');
  await click(page, between(ten[0], ten[1], 0.6));
  const [x, y] = await pixel(page, lastOf(ten));
  await page.mouse.click(x, y + 100);
  await page.keyboard.up('Shift');
  await page.locator('.heading', { hasText: '2 objects' }).waitFor();
  await button('Add as geo lines').click();
  await page.locator('.heading', { hasText: '2 geo lines' }).waitFor();
  await click(page, between(nine[0], nine[1], 0.25));
  await page.locator('.heading', { hasText: '1 geo line' }).waitFor();
  await page.waitForTimeout(450);
  // The new line lies on top. Another click goes to the one below.
  await click(page, between(nine[0], nine[1], 0.25));
  await page.locator('.heading', { hasText: 'OpenStreetMap · Stand · 72.0 m' }).waitFor();
  await button('Add its name as free text').click();
  await page.getByLabel('Text', { exact: true }).waitFor();
  await save(page);

  const added = (text: string, before: string) => text.split('\r\n').filter((l) => !before.split('\r\n').includes(l));
  const place = (p: LatLon, by = ' ') => `${formatCoord(p.lat, 'lat')}${by}${formatCoord(p.lon, 'lon')}`;
  assert.deepEqual(added(await now(page, ESE), ese), [`${place(nine[1], ':')}:EDZZ Labels:9`]);
  assert.deepEqual(added(await now(page, SCT), sct), [
    `EDZZ Lines ${place(nine[0])} ${place(nine[1])}`,
    `${place(ten[0])} ${place(ten[1])}`,
    `zzBuilding ${place(hangar.pts[0])}`,
    ...hangar.pts.slice(1).map((p) => place(p)),
  ]);
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('objects with several names or none can be taken over too, and the keyboard stays with the map', async () => {
  const text = new TextDecoder().decode(DATA).replace('k="ref" v="9"', 'k="ref" v="9;19"').replace('k="ref" v="10"', 'k="note" v="no name"');
  const { page, errors } = await opened(session, { ...ALL, [OSM]: latin1(text) });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const [nine, ten, five] = ['9', '10', '5'].map((ref) => itemOf('stand', ref).pts);
  await page.keyboard.press('o');
  await page.mouse.move(...(await pixel(page, nine[1])));
  await page.mouse.wheel(0, -500);
  await click(page, between(ten[0], ten[1], 0.6));
  await page.locator('.heading', { hasText: 'OpenStreetMap · Stand' }).waitFor();
  assert.ok(await page.locator('[aria-label="Add to the ground network"][aria-disabled]').isVisible(), 'an end point needs a name');
  await click(page, between(nine[0], nine[1], 0.6));
  await page.keyboard.down('Shift');
  await click(page, between(five[1], five[2], 0.6));
  await page.keyboard.up('Shift');
  await page.locator('.heading', { hasText: '2 objects' }).waitFor();
  await button('Add its name as free text').click();
  await page.locator('.heading', { hasText: '2 texts' }).waitFor();
  // There was no field for a name. The next one that opens has to be clicked first.
  await page.keyboard.press('o');
  await click(page, coordsOf(ese, 'TAXI:B/G5:10:1:G5')[0]);
  await page.getByLabel('Name', { exact: true }).waitFor();
  await page.keyboard.press('t');
  await page.getByRole('button', { name: 'Draw a taxiway', pressed: true }).waitFor();
  await page.keyboard.press('Escape');
  await save(page);
  const labels = (await now(page, ESE)).split('\r\n').filter((l) => l.includes(':EDZZ Labels:'));
  assert.deepEqual(labels.map((l) => l.split(':').at(-1)), ['9/19', '5']);
  assert.ok((await now(page, ESE)).includes('TAXI:B/G5:10:1:G5'));
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('drawing snaps to it, so that a taxiway can be traced', async () => {
  const { page } = await opened(session, ALL);
  await page.keyboard.press('o');
  await page.keyboard.press('t');
  const stand = itemOf('stand', '10').pts;
  // Beside the place, by less than a click would miss it.
  for (const p of stand) {
    const [x, y] = await pixel(page, p);
    await page.mouse.move(x + 3, y + 3);
    await settle(page);
    await page.mouse.click(x + 3, y + 3);
    await settle(page);
  }
  await page.keyboard.press('Enter');
  await setField(page, 'Name', 'X');
  await save(page);
  const [from, to] = coordsOf(await now(page, ESE), 'TAXI:X:');
  assert.deepEqual([from, to].map((p) => formatCoord(p.lon, 'lon')), stand.map((p) => formatCoord(p.lon, 'lon')));
  await page.context().close();
});

test('kinds can be left out, and what isn’t on the map can’t be clicked', async () => {
  const { page } = await opened(session, ALL);
  await page.keyboard.press('o');
  await page.getByRole('button', { name: 'OpenStreetMap, show the list' }).click();
  const place = middle(itemOf('building', 'Hangar 1').pts);
  await click(page, place);
  await page.locator('.heading', { hasText: 'Hangar 1' }).waitFor();
  await page.getByRole('checkbox', { name: 'Buildings' }).uncheck();
  assert.equal(await page.locator('.heading', { hasText: 'Hangar 1' }).count(), 0, 'what isn’t shown isn’t selected');
  await page.waitForTimeout(450);
  await click(page, place);
  assert.equal(await page.locator('.heading', { hasText: 'Hangar 1' }).count(), 0);
  await page.getByRole('checkbox', { name: 'Buildings' }).check();
  await page.waitForTimeout(450);
  await click(page, place);
  await page.locator('.heading', { hasText: 'Hangar 1' }).waitFor();
  await page.context().close();
});

test('with a scenario the layer is only there to look at', async () => {
  const { page, errors } = await opened(session, { ...ALL, 'EDZZ/EDZZ_TWR_26.txt': example('EDZZ_TWR_26.txt') });
  await page.locator('.picker-field.scenario select').selectOption('EDZZ/EDZZ_TWR_26.txt');
  await page.keyboard.press('o');
  await credit(page).waitFor();
  assert.equal(await page.getByRole('tab', { name: 'OSM' }).count(), 0);
  await click(page, middle(itemOf('building', 'Hangar 1').pts));
  assert.equal(await page.locator('.heading', { hasText: 'Hangar 1' }).count(), 0);
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('files that don’t help say why, and keep nothing else from opening', async () => {
  const { page, errors } = await newPage(session);
  const from = (name: string, text: string | Uint8Array) => (writeFileSync(join(dir, name), typeof text === 'string' ? latin1(text) : text), join(dir, name));
  const text = new TextDecoder().decode(DATA);
  await drop(page, from('early.osm', DATA));
  await page.getByText('early.osm is ready. Now open the sector files.').waitFor();
  await openFolder(page, { ...FILES, 'EDZZ/half.osm': latin1(text.slice(0, text.length / 2)) });
  await page.getByText('half.osm is incomplete.').waitFor();
  await page.getByRole('tab', { name: 'OSM' }).click();
  assert.deepEqual(await list(page), DIFFERENT, 'the one from before is still there');
  await drop(page, from('far.osm', text.replaceAll('lat="55.', 'lat="45.')));
  await page.getByText('far.osm is about none of the airports here.').waitFor();
  await drop(page, from('interpreter (1).xml', '<?xml version="1.0"?><osm version="0.6"><note>x</note></osm>'));
  await page.getByText('interpreter (1).xml has no taxiways, stands or runways.').waitFor();
  await drop(page, from('notes.xml', '<notes/>'));
  await page.getByText('No EuroScope file among these.').waitFor();
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('without an .ese file there is still something to draw on', async () => {
  const { page } = await opened(session, { [SCT]: FILES[SCT], [OSM]: DATA });
  await page.getByRole('tab', { name: 'OSM' }).click();
  await page.getByText('Comparing needs an .ese file.').waitFor();
  await click(page, middle(itemOf('building', 'Hangar 1').pts));
  await page.getByRole('button', { name: 'Add as region' }).click();
  await save(page);
  assert.match(await now(page, SCT), /^REGIONNAME EDZZ Buildings\r\nzzBuilding N055/m);
  await openMenu(page, 'Example airport');
  await page.context().close();
});
