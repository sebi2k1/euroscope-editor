import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { parkedAt } from '../../src/core/traffic/parking.ts';
import { ASR, picture, settle, start, type Session } from './browser.ts';
import { openTraffic, row, saved, taxis } from './traffic.ts';

/** The lists that open under fields. They belong to the page, because the browser's own flicker. */

let session: Session;
before(async () => {
  session = await start();
});
after(() => session.close());

const STAND = 'Stand or holding point';
const field = (page: Page, label = STAND) => page.getByLabel(label, { exact: true });
const options = (page: Page) => page.getByRole('listbox').getByRole('option');
const chosen = (page: Page) => page.getByRole('listbox').getByRole('option', { selected: true });
const hasKeys = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName);
/** Whether two boxes touch, one above the other. */
const at = async (page: Page, label = STAND) => {
  const [list, own] = [(await page.getByRole('listbox').boundingBox())!, (await field(page, label).boundingBox())!];
  return { below: Math.abs(list.y - own.y - own.height) < 1.5, above: Math.abs(list.y + list.height - own.y) < 1.5, list, own };
};

test('the list of stands shows all of them with who stands there, and lights them up', async () => {
  const page = await openTraffic(session);
  await row(page, 'MUS12A').click();
  await field(page).click();
  assert.deepEqual(await options(page).allTextContents(), ['A1', 'A2', 'A3', 'A4', 'A5', 'G1', 'G2', 'G3', 'G4', 'G5MUS7', 'G6', 'G7', 'G8XMP415']);
  assert.equal(await chosen(page).textContent(), 'G2', 'where it stands now');
  await page.mouse.move(700, 400);
  await settle(page);
  const before = await picture(page);
  await options(page).filter({ hasText: 'G7' }).hover();
  await settle(page);
  assert.ok(!(await picture(page)).equals(before), 'the stand is lit on the map');
  await options(page).filter({ hasText: 'G7' }).click();
  assert.equal(await page.getByRole('listbox').count(), 0);
  assert.equal(await field(page).inputValue(), 'G7');
  assert.equal(await hasKeys(page), 'BODY', 'the keys belong to the map again');
  const { come, plane } = await saved(page);
  assert.equal(come.length, 1);
  assert.equal(parkedAt(plane('MUS12A'), taxis)?.piece.end, 'G7');
  await page.context().close();
});

test('typing narrows the list down, arrows go through it, and Escape goes back', async () => {
  const page = await openTraffic(session);
  await row(page, 'MUS12A').click();
  await field(page).click();
  const wide = (await at(page)).list;
  await page.keyboard.type('a');
  assert.deepEqual(await options(page).allTextContents(), ['A1', 'A2', 'A3', 'A4', 'A5'], 'the first click marked all of the old value');
  const narrow = (await at(page)).list;
  assert.deepEqual([narrow.x, narrow.y, narrow.width], [wide.x, wide.y, wide.width], 'it only gets shorter');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('4');
  assert.deepEqual(await options(page).allTextContents(), ['A4', 'G4']);
  assert.equal(await chosen(page).count(), 0);
  for (const [key, name] of [['ArrowDown', 'A4'], ['ArrowDown', 'G4'], ['ArrowDown', 'G4'], ['ArrowUp', 'A4']]) {
    await page.keyboard.press(key);
    assert.equal(await field(page).inputValue(), name);
    assert.equal(await chosen(page).textContent(), name);
  }
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('listbox').count(), 0);
  assert.equal(await field(page).inputValue(), 'G2');
  await page.getByRole('button', { name: 'Undo' }).and(page.locator('[aria-disabled]')).waitFor();

  // Without the mouse. What the arrows chose is taken when the field is left.
  await field(page).focus();
  assert.equal(await page.getByRole('listbox').count(), 0, 'going through the fields opens nothing');
  await page.keyboard.press('ArrowDown');
  assert.equal(await chosen(page).textContent(), 'G2');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  assert.equal(await page.getByRole('listbox').count(), 0);
  assert.equal(await field(page).inputValue(), 'G3');
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('status').getByText('Undone: Move of MUS12A').waitFor();
  assert.equal(await field(page).inputValue(), 'G2', 'it was a single change');

  // A name that isn't in the list is no reason to take another one.
  await field(page, 'Aircraft type').fill('B7');
  assert.deepEqual(await options(page).allTextContents(), ['B738']);
  await page.keyboard.press('Enter');
  assert.equal(await field(page, 'Aircraft type').inputValue(), 'B7');
  await page.context().close();
});

test('the arrow opens and closes the list, and so does a click elsewhere', async () => {
  const page = await openTraffic(session);
  await row(page, 'MUS12A').click();
  const arrow = page.locator('.entry', { has: field(page) }).locator('button');
  await arrow.click();
  assert.equal(await options(page).count(), 13);
  await arrow.click();
  assert.equal(await page.getByRole('listbox').count(), 0);
  assert.equal(await hasKeys(page), STAND, 'one can go on typing');
  await arrow.click();
  await page.keyboard.type('G6');
  await page.getByRole('heading', { name: 'MUS12A' }).click();
  assert.equal(await page.getByRole('listbox').count(), 0);
  assert.equal(await field(page).inputValue(), 'G6', 'what was typed counts');
  await page.context().close();
});

test('a list stays at its field and inside the window', async () => {
  const page = await openTraffic(session);
  await row(page, 'MUS12A').click();
  await field(page).click();
  let now = await at(page);
  assert.ok(now.below && !now.above);
  // The window gets so low that there is more room above the field.
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 380 });
  await field(page).click();
  now = await at(page);
  assert.ok(now.above, 'above it, where the room is');
  assert.ok(now.list.y >= 0);
  assert.equal(await chosen(page).textContent(), 'G2');
  const { list, own } = now;
  await page.locator('.window.right .body').evaluate((e) => e.scrollBy(0, 10));
  await settle(page);
  now = await at(page);
  assert.equal(now.own.y, own.y - 10);
  assert.equal(now.list.y + now.list.height, list.y + list.height - 10, 'it goes along');
  // At the edge on the right, it is wider than its field.
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 860 });
  await field(page, 'Destination').click();
  now = await at(page, 'Destination');
  assert.ok(now.list.x + now.list.width <= 1440);
  assert.ok(now.list.width >= now.own.width);
  await page.context().close();
});

test('the lists of the bar are drawn by the page as well, and give the keys back after a click', async () => {
  const page = await openTraffic(session);
  await row(page, 'MUS12A').click();
  assert.equal(await page.locator('datalist').count(), 0);
  const looks = await page.locator('select').evaluateAll((all) => all.map((e) => getComputedStyle(e).appearance));
  assert.ok(looks.length === 4 && looks.every((l) => l === 'base-select'), looks.join());
  const screen = page.locator('.picker-field.screens select');
  const width = async () => (await screen.boundingBox())!.width;
  const wide = await width();
  await screen.click();
  await page.waitForTimeout(500);
  assert.equal(await page.getByRole('tooltip').count(), 0, 'no tooltip over the open list');
  await screen.locator('option', { hasText: 'EDZZ_GND' }).hover();
  await page.waitForTimeout(500);
  assert.equal(await page.getByRole('tooltip').count(), 0);
  await screen.locator('option', { hasText: 'EDZZ_GND' }).click();
  assert.equal(await screen.inputValue(), ASR);
  assert.equal(await width(), wide, 'the bar stays as it is');
  assert.equal(await hasKeys(page), 'BODY');
  // Without the mouse, the keyboard stays where it is.
  await screen.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  assert.equal(await screen.inputValue(), '');
  assert.equal(await page.evaluate(() => document.activeElement?.closest('.picker-field')?.className), 'picker-field screens');
  await page.context().close();
});
