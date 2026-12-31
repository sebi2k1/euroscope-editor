import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { click, coordsOf, ese, find, opened, type Session, setField, start } from './browser.ts';

/** The route tester: how one gets from one place on the ground to another, or why one doesn't. */

let session: Session;
before(async () => {
  session = await start();
});
after(() => session.close());

const endOf = (header: string) => coordsOf(ese, header).at(-1)!;
const length = async (page: Page) => Number((await page.locator('.result strong').textContent())!.replace(/\D/g, ''));
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('a route goes the shortest way between places by name, and is shorter once the network is repaired', async () => {
  const { page } = await opened(session);
  await page.getByRole('tab', { name: 'Route' }).click();
  await setField(page, 'From', 'Z9');
  await page.getByText('No stand, holding point or exit is called “Z9”.').waitFor();
  await setField(page, 'From', 'G8');
  await setField(page, 'To', 'A5');
  // B2 stops 2 m short of A, so the way out leads back past all stands.
  const long = await length(page);
  await page.getByRole('tab', { name: 'Checks' }).click();
  await button(page, 'Join them').click();
  await page.getByRole('tab', { name: 'Route' }).click();
  const short = await length(page);
  assert.ok(long > 2600 && short < 1200, `${long} m before, ${short} m after`);
  assert.deepEqual(await page.locator('.legs li button > span:first-child').allTextContents(), ['B/G8 (G8)', 'B', 'B2', 'A× 2', 'A5 (A5)']);
  await page.context().close();
});

test('its places are chosen on the map, and it says what is in the way', async () => {
  const { page, errors } = await opened(session);
  await page.getByRole('tab', { name: 'Route' }).click();
  await button(page, 'Pick from on the map').click();
  await click(page, endOf('TAXI:B/G1:'));
  // After the start comes the end.
  await click(page, endOf('TAXI:A1:15:1:A1'));
  assert.deepEqual([await page.getByLabel('From', { exact: true }).inputValue(), await page.getByLabel('To', { exact: true }).inputValue()], ['G1', 'A1']);
  assert.equal(await length(page), 1282);
  await page.getByRole('radio', { name: 'Ground vehicle' }).check();
  await page.getByText('No route. A usage flag on the way keeps vehicles out.').waitFor();
  await page.getByRole('radio', { name: 'Aircraft' }).check();

  await button(page, 'Pick to on the map').click();
  await click(page, endOf('TAXI:V1:'));
  await page.getByText('No route. The two places aren’t connected.').waitFor();
  await button(page, 'Swap start and end').click();
  assert.equal(await page.getByLabel('From', { exact: true }).inputValue(), 'Junction of V1');
  await button(page, 'Open the checks').click();
  await page.getByText('Not connected to the main network').waitFor();
  await page.getByRole('tab', { name: 'Edit' }).click();
  await find(page, 'V1', 'V1');
  await page.keyboard.press('Delete');
  await page.getByRole('tab', { name: 'Route' }).click();
  await page.getByText('No route. One of the two places is no longer there.').waitFor();
  assert.deepEqual(errors, []);
  await page.context().close();
});
