import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { distance, type LatLon } from '../../src/core/geo/coords.ts';
import { addedLines, changedLines } from '../helpers.ts';
import { at, between, click, drag, ESE, ese, FILES, now, opened, pixel, readFile, save, SCT, sct, type Session, setField, settle, start } from './browser.ts';

/** Regions, geo lines and texts of the map: drawn, moved, changed and deleted, judged by the bytes that end up on disk. */

let session: Session;
before(async () => {
  session = await start();
});
after(() => session.close());

const lines = sct.split('\r\n');
/** The positions in a line of the .sct file. */
const placesIn = (line: string): LatLon[] => [...line.matchAll(/([NS][\d.]+)\s+([EW][\d.]+)/g)].map(([, lat, lon]) => at(lat, lon));
const TERMINAL = lines.slice(lines.indexOf('REGIONNAME EDZZ Buildings') + 1).slice(0, 8).flatMap(placesIn);
/** Inside the terminal, away from its label. */
const IN_TERMINAL = between(between(TERMINAL[0], TERMINAL[3], 0.5), TERMINAL[7], 0.6);
const standText = (name: string): LatLon => {
  const [lat, lon] = ese.split('\r\n').find((line) => line.endsWith(`EDZZ STAND:${name}`))!.split(':');
  return at(lat, lon);
};

const titled = (page: Page, name: string) => page.getByRole('heading', { name, exact: true }).waitFor();
const press = async (page: Page, key: string) => {
  await page.locator('.map').focus();
  await page.keyboard.press(key);
  await settle(page);
};

async function zoomTo(page: Page, place: LatLon, steps: number): Promise<void> {
  await page.mouse.move(...(await pixel(page, place)));
  for (let i = 0; i < steps; i++) await page.mouse.wheel(0, -400);
  await settle(page);
}

test('regions change colour and shape, and Delete takes the marked corner before the region', async () => {
  const { page } = await opened(session);
  await click(page, IN_TERMINAL);
  await titled(page, 'EDZZ Buildings');
  await drag(page, TERMINAL[0], [-10, 4], 'Control');
  await setField(page, 'Colour', 'zzApron');
  await save(page);
  const changes = changedLines(sct, await now(page, SCT));
  assert.equal(changes.length, 2, changes.join('\n'));
  assert.match(changes[1], /^\+zzApron N055\.\d\d\.\d\d\.\d{3} E005\.\d\d\.\d\d\.\d{3}\r$/);
  await press(page, 'Control+z');
  await press(page, 'Control+z');

  // A corner is drawn out of the middle of a side.
  await drag(page, between(TERMINAL[0], TERMINAL[1]), [15, 15], 'Control');
  await save(page);
  assert.equal(addedLines(sct, await now(page, SCT)).length, 1);
  await press(page, 'Delete');
  await save(page);
  assert.deepEqual(await readFile(page, SCT), FILES[SCT]);
  await press(page, 'Delete');
  await save(page);
  assert.equal(addedLines(await now(page, SCT), sct).length, 9);
  await page.context().close();
});

test('a region still shows under its new name, a typed position moves its corner, and it can be drawn below others', async () => {
  const { page, errors } = await opened(session);
  await click(page, IN_TERMINAL);
  await setField(page, 'Name', 'EDZZ Terminal');
  await press(page, 'Escape');
  await click(page, between(TERMINAL[0], TERMINAL[3], 0.3));
  await titled(page, 'EDZZ Terminal');

  await setField(page, 'Position of point 1', 'here');
  await page.locator('.toast', { hasText: 'Not a position.' }).waitFor();
  await setField(page, 'Position of point 1', '55.1975 5.4164');
  await save(page);
  assert.deepEqual(changedLines(sct, await now(page, SCT)), [
    '-REGIONNAME EDZZ Buildings\r', '+REGIONNAME EDZZ Terminal\r', '-zzBuilding N055.11.51.013 E005.24.59.031\r', '+zzBuilding N055.11.51.000 E005.24.59.040\r',
  ]);

  const lastOnes = async () => [...(await now(page, SCT)).matchAll(/^REGIONNAME EDZZ (\w+)/gm)].map(([, name]) => name).slice(-3);
  await page.getByRole('button', { name: 'Draw earlier, below' }).click();
  await save(page);
  assert.deepEqual(await lastOnes(), ['Terminal', 'Apron', 'Runway']);
  await page.getByRole('button', { name: 'Draw later, on top' }).click();
  await save(page);
  assert.deepEqual(await lastOnes(), ['Apron', 'Terminal', 'Runway']);
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('new regions and geo lines get what the form says, and meet the corners they are drawn to', async () => {
  const { page, errors } = await opened(session);
  const [x, y] = await pixel(page, TERMINAL[0]);
  const draw = async () => {
    // Beside the corner, it is still met exactly.
    for (const [dx, dy] of [[4, 3], [-90, 20], [-60, 80]]) await page.mouse.click(x + dx, y + dy);
    await page.keyboard.press('Enter');
  };
  const corner = 'N055.11.51.013 E005.24.59.031';
  await page.keyboard.press('r');
  await titled(page, 'New region');
  await setField(page, 'Name', 'EDZZ Buildings');
  await setField(page, 'Colour', 'zzRed');
  await draw();
  await titled(page, 'EDZZ Buildings');
  await save(page);
  const withRegion = await now(page, SCT);
  const [name, first, ...others] = addedLines(sct, withRegion);
  assert.deepEqual([name, first, others.length], ['REGIONNAME EDZZ Buildings', `zzRed ${corner}`, 2]);

  await page.keyboard.press('l');
  await titled(page, 'New geo lines');
  await setField(page, 'Group', 'EDZZ Holding');
  await draw();
  await titled(page, 'EDZZ Holding');
  await save(page);
  const [one, other, ...more] = addedLines(withRegion, await now(page, SCT));
  assert.ok(one.startsWith(corner) && one.endsWith(' zzRed'), 'the colour is that of the group');
  assert.deepEqual([placesIn(one)[1], more], [placesIn(other)[0], []]);
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('while drawing, Backspace takes back a point, and a click on the first corner or a double click finishes', async () => {
  const { page, errors } = await opened(session);
  const [a, b, c, wrong] = [['20', '24.10'], ['30', '24.20'], ['20', '24.40'], ['30', '25.00']].map(([lat, lon]) => at(`N055.12.${lat}.000`, `E005.${lon}.000`));
  await page.keyboard.press('r');
  for (const place of [a, wrong]) await click(page, place);
  await page.keyboard.press('Backspace');
  await click(page, b);
  await page.keyboard.press('Enter');
  await page.getByRole('alert').getByText('A region needs three corners.').waitFor();
  for (const place of [c, a]) await click(page, place);
  await titled(page, 'EDZZ Area');
  await save(page);
  const withRegion = await now(page, SCT);
  const corners = addedLines(sct, withRegion).flatMap(placesIn);
  assert.equal(corners.length, 3);
  for (const [i, place] of [a, b, c].entries()) assert.ok(distance(corners[i], place) < 5, `corner ${i + 1} is where it was clicked`);

  // The new lines meet the corners of the new region.
  await page.keyboard.press('l');
  for (const place of [a, b]) await click(page, place);
  await page.mouse.dblclick(...(await pixel(page, c)));
  await titled(page, 'EDZZ Lines');
  await save(page);
  assert.deepEqual(addedLines(withRegion, await now(page, SCT)).map(placesIn), [corners.slice(0, 2), corners.slice(1)]);
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('a geo line is moved at its end and split in the middle, and a double click takes the whole chain', async () => {
  const { page } = await opened(session);
  // Without the ground network, the markings under it can be clicked.
  await page.getByRole('button', { name: 'Ground network' }).click();
  // The fast exit A2 is drawn with four lines in a row.
  const first = lines.findIndex((line) => line.includes('N055.12.06.177 E005.25.01.246'));
  const [from, to] = placesIn(lines[first]);
  const place = between(from, to, 0.3);
  await zoomTo(page, to, 1);
  await click(page, place);
  await titled(page, 'EDZZ Markings');

  await drag(page, to, [0, 12], 'Control');
  await save(page);
  const moved = (await now(page, SCT)).split('\r\n');
  assert.deepEqual(moved.toSpliced(first, 2), lines.toSpliced(first, 2));
  assert.deepEqual(placesIn(moved[first])[1], placesIn(moved[first + 1])[0], 'the next line still begins where this one ends');
  await press(page, 'Control+z');

  await drag(page, between(from, to), [0, 12], 'Control');
  await save(page);
  const split = (await now(page, SCT)).split('\r\n');
  assert.deepEqual(split.toSpliced(first, 2), lines.toSpliced(first, 1));
  const [[start, middle], [another, end]] = split.slice(first).map(placesIn);
  assert.deepEqual([start, middle, end], [from, another, to]);
  await press(page, 'Control+z');

  await page.mouse.dblclick(...(await pixel(page, place)));
  await page.getByText('4 geo lines').waitFor();
  await press(page, 'Delete');
  await save(page);
  assert.deepEqual((await now(page, SCT)).split('\r\n'), lines.toSpliced(first, 4));
  await page.context().close();
});

test('texts are moved, put into another group and deleted together', async () => {
  const { page } = await opened(session);
  const [g1, g2] = ['G1', 'G2'].map(standText);
  await zoomTo(page, g1, 1);
  await click(page, g1);
  await titled(page, 'G1');
  await page.keyboard.down('Shift');
  await click(page, g2);
  await page.keyboard.up('Shift');
  await titled(page, '2 texts');
  await drag(page, g2, [30, 20]);
  await setField(page, 'Group', 'EDZZ PARKING');
  await save(page);
  const changes = changedLines(ese, await now(page, ESE));
  const added = changes.filter((c) => c.startsWith('+')).map((c) => c.split(':'));
  assert.deepEqual([changes.length, ...added.map((fields) => fields.slice(2).join(':'))], [4, 'EDZZ PARKING:G1\r', 'EDZZ PARKING:G2\r']);
  const [to1, to2] = added.map(([lat, lon]) => at(lat.slice(1), lon));
  const step = (from: LatLon, to: LatLon) => [to.lat - from.lat, to.lon - from.lon].map((degrees) => degrees.toFixed(6));
  assert.deepEqual(step(g1, to1), step(g2, to2), 'they keep their distance');

  await press(page, 'Delete');
  await save(page);
  assert.deepEqual(addedLines(await now(page, ESE), ese).map((line) => line.split(':').at(-1)), ['G1', 'G2']);
  await page.context().close();
});

test('a runway can be looked at, but comes with the sector data', async () => {
  const { page } = await opened(session);
  const [from, to] = placesIn(lines.find((line) => line.startsWith('08  26'))!);
  await click(page, between(from, to, 0.85));
  await titled(page, 'EDZZ Musterhafen 08-26');
  assert.match((await page.locator('.heading p').textContent())!, /^Runway · 2\s600 m · 080° true from 08$/);
  assert.equal(await page.getByRole('button', { name: 'Delete' }).count(), 0);
  await page.context().close();
});
