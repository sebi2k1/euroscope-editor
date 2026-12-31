import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { distance } from '../../src/core/geo/coords.ts';
import { ASR, between, click, coordsOf, ESE, ese, FILES, now, opened, picture, pixel, save, screenOf, type Session, settle, start, viewOf } from './browser.ts';

/** Mouse, keys and windows, the way people know them from EuroScope. */

let session: Session;
before(async () => {
  session = await start();
});
after(() => session.close());

test('the right button moves the map while drawing, and a right click finishes', async () => {
  const { page, errors } = await opened(session);
  const b = coordsOf(ese, 'TAXI:B:15:1', 2);
  await page.keyboard.press('t');
  await click(page, between(b[0], b[1], 0.5));
  const before = await viewOf(page);
  await page.mouse.move(500, 700);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(440, 660, { steps: 4 });
  await page.mouse.up({ button: 'right' });
  await settle(page);
  assert.notDeepEqual((await viewOf(page)).slice(0, 2), before.slice(0, 2), 'the map has moved');
  const [x, y] = await pixel(page, between(b[0], b[1], 0.5));
  await page.mouse.click(x - 60, y + 50);
  await page.mouse.click(x - 60, y + 50, { button: 'right' });
  // The first point was still there after moving the map.
  await page.locator('.heading', { hasText: 'Taxiway' }).waitFor();
  await save(page);
  assert.equal((await now(page, ESE)).split('TAXI:B:15:1').length, ese.split('TAXI:B:15:1').length + 2, 'one new piece, and B split where it starts');
  // With nothing drawn, the same click puts the tool away.
  await page.mouse.click(x - 60, y + 80, { button: 'right' });
  await page.getByRole('button', { name: 'Select and move', pressed: true }).waitFor();
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('two fingers move and zoom the map, and what lies between them stays there', async () => {
  const { page, errors } = await opened(session);
  const a3 = coordsOf(ese, 'TAXI:A3:')[0];
  const [x, y] = await pixel(page, a3);
  const scale = (await viewOf(page))[2];
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...fingers: [x: number, y: number][]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: fingers.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', [x - 40, y]);
  await touch('touchStart', [x - 40, y], [x + 40, y]);
  await touch('touchMove', [x - 50, y + 30], [x + 110, y + 30]);
  await touch('touchEnd');
  const [x2, y2] = await pixel(page, a3);
  assert.ok(Math.abs((await viewOf(page))[2] / scale - 2) < 0.01, 'twice as far apart, twice as large');
  assert.ok(Math.hypot(x2 - x - 30, y2 - y - 30) < 1, `moved by ${x2 - x} and ${y2 - y} pixels`);
  await page.getByRole('heading', { name: 'EDZZ' }).waitFor();
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('the scale at the bottom is right from the start', async () => {
  const { page } = await opened(session);
  const [from, to] = [coordsOf(ese, 'TAXI:A:20:1')[0], coordsOf(ese, 'TAXI:A:20:1', 4)[1]];
  const compare = async () => {
    const [[x0, y0], [x1, y1]] = [await pixel(page, from), await pixel(page, to)];
    const perPixel = distance(from, to) / Math.hypot(x1 - x0, y1 - y0);
    const [metres, width] = await page.locator('.scale').evaluate((e) => [parseFloat(e.textContent!), parseFloat((e.firstElementChild as HTMLElement).style.width)]);
    assert.ok(Math.abs(metres / width / perPixel - 1) < 0.01, `${metres} m are ${width} pixels, but one is ${perPixel} m`);
  };
  await compare();
  await page.keyboard.press('+');
  await compare();
  await page.context().close();
});

test('keys lead through screens and views and are listed under ?', async () => {
  const { page } = await opened(session);
  const plain = await viewOf(page);
  await page.keyboard.press('F7');
  await settle(page);
  assert.equal(await screenOf(page), ASR);
  const own = await viewOf(page);
  await page.keyboard.press('+');
  await page.keyboard.press('Control+Home');
  await settle(page);
  assert.deepEqual(await viewOf(page), own, 'back to the view of the screen file');
  await page.keyboard.press('F7');
  await settle(page);
  assert.deepEqual([await screenOf(page), await viewOf(page)], ['', plain], 'and over the plain map');

  await page.keyboard.press('?');
  const list = page.getByRole('dialog');
  await list.getByText('Draw a taxiway').waitFor();
  // The keys of the map rest while it is open.
  await page.keyboard.press('t');
  await page.keyboard.press('Escape');
  await list.waitFor({ state: 'detached' });
  assert.ok(await page.getByRole('button', { name: 'Select and move', pressed: true }).isVisible());
  await page.keyboard.press('3');
  await page.locator('.toast', { hasText: 'come from a profile' }).waitFor();
  await page.context().close();
});

test('tooltips explain symbols to mouse and keyboard, and say why something can’t be used', async () => {
  const { page } = await opened(session, { [ESE]: FILES[ESE] });
  const tip = page.getByRole('tooltip');
  const region = page.getByRole('button', { name: 'Draw a region' });
  assert.ok(await region.isDisabled());
  await region.hover();
  await tip.getByText('Needs an .sct file').waitFor();
  await page.mouse.move(600, 500);
  await tip.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Draw a runway exit' }).focus();
  await page.keyboard.press('Shift+Tab');
  await tip.getByText('Draw a taxiway').waitFor();
  await page.keyboard.press('Escape');
  await tip.waitFor({ state: 'detached' });
  await region.click({ force: true });
  await page.getByRole('button', { name: 'Select and move', pressed: true }).waitFor();
  await page.context().close();
});

test('windows roll up and give their room to the map', async () => {
  const { page } = await opened(session);
  const width = async () => (await page.locator('.map').boundingBox())!.width;
  const narrow = await width();
  await page.getByRole('button', { name: 'Roll up Layers' }).click();
  await page.getByRole('button', { name: 'Roll up Details' }).click();
  await settle(page);
  assert.ok((await width()) > narrow + 400);
  assert.equal(await page.getByLabel('Find a layer').count(), 0);
  // Choosing a tab opens its window again.
  await page.getByRole('tab', { name: 'Exits' }).click();
  await page.locator('.exits strong').first().waitFor();
  await page.context().close();
});

test('a row lights up on the map while the pointer is on it, and goes dark when the row goes', async () => {
  const { page } = await opened(session);
  await page.getByLabel('Find', { exact: true }).fill('G4');
  await settle(page);
  const dark = await picture(page);
  const row = page.locator('.list button', { hasText: 'B/G4' });
  await row.hover();
  await settle(page);
  assert.ok(!(await picture(page)).equals(dark));
  await page.getByLabel('Find', { exact: true }).hover();
  await settle(page);
  assert.ok((await picture(page)).equals(dark));

  await row.click();
  await page.keyboard.press('Escape');
  await settle(page);
  const closer = await picture(page);
  await row.click();
  await page.locator('.points li').first().hover();
  await page.keyboard.press('Escape');
  await settle(page);
  assert.ok((await picture(page)).equals(closer));
  await page.context().close();
});

test('the Open menu closes on Escape and on a click elsewhere, and nothing else is lost', async () => {
  const { page } = await opened(session);
  const b = coordsOf(ese, 'TAXI:B:15:1', 2);
  await click(page, between(b[0], b[1], 0.5));
  const marked = page.locator('.heading', { hasText: 'Taxiway' });
  await marked.waitFor();
  const item = page.getByRole('button', { name: 'Example airport' });
  const menu = page.getByRole('button', { name: 'Open', exact: true });
  await menu.click();
  await item.waitFor();
  await page.keyboard.press('Escape');
  await item.waitFor({ state: 'hidden' });
  assert.equal(await marked.count(), 1, 'still selected');
  await menu.click();
  await item.waitFor();
  await page.locator('.status').click();
  await item.waitFor({ state: 'hidden' });
  await page.context().close();
});
