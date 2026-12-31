import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Locator, Page } from 'playwright-core';
import type { LatLon } from '../src/core/geo/coords.ts';
import { coordsOf, drag, ese, FILES, find, newPage, openFolder, pixel, setField, settle, start } from '../test/browser/browser.ts';
import { example, latin1, textOf } from '../test/helpers.ts';

/** Takes the pictures of the manual and the README from the built page, with the made-up airport that the tests use. */

const OUT = fileURLToPath(new URL('../docs/pictures/', import.meta.url));
const SCENARIO = 'EDZZ/Scenarios/EDZZ_TWR_26.txt';
/** The second arrival comes five minutes earlier than in the example, which is too close. */
const TIGHT = latin1(textOf(example('EDZZ_TWR_26.txt')).replace('START:6', 'START:1'));
const PACKAGE = { ...FILES, 'EDZZ/EDZZ.osm': example('EDZZ.osm'), [SCENARIO]: TIGHT };

/** What gets a number: a place on the map, or a frame around one or more elements. */
type Part = LatLon | Locator | readonly Locator[];

/** Each one prepares a new page and gives the parts to number from 1 on. */
const PICTURES: Record<string, (page: Page) => Promise<Part[]>> = {
  async editor(page) {
    await chooseAircraft(page, 'MUS7');
    return [];
  },

  async overview(page) {
    return [
      cell(page, 'Open'),
      [page.locator('.airport'), page.locator('.scenario')],
      page.locator('.tools'),
      [cell(page, 'Undo'), cell(page, 'Mouse and keys')],
      page.locator('.window.left'),
      page.getByRole('tablist'),
      page.locator('.status'),
    ];
  },

  async ground(page) {
    await find(page, 'G4', 'B/G4');
    return [coordsOf(ese, 'TAXI:B/G4:')[1], details(page, '.cells'), details(page, '.form'), details(page, '.source')];
  },

  async openstreetmap(page) {
    const layer = page.locator('.window.left section', { has: page.getByRole('heading', { name: 'OpenStreetMap' }) });
    await layer.getByRole('checkbox', { name: 'OpenStreetMap on the map' }).check();
    await page.getByRole('tab', { name: 'OSM' }).click();
    return [layer, details(page, '.findings'), details(page, '.fix.all')];
  },

  async scenario(page) {
    await chooseAircraft(page, 'MUS7');
    return [[cell(page, 'Add a departure'), cell(page, 'Add an arrival')], details(page, '.form')];
  },

  async sequence(page) {
    await chooseAircraft(page, 'MUS7');
    await page.getByRole('tab', { name: 'Sequence' }).click();
    await page.locator('.landings button').nth(1).click();
    return [page.locator('.time-bar'), page.locator('.landings button').nth(1), details(page, '.form')];
  },

  async changes(page) {
    await find(page, 'G4', 'B/G4');
    await drag(page, coordsOf(ese, 'TAXI:B/G4:')[1], [-6, 40]);
    await setField(page, 'Maximum speed (kt)', '8');
    await page.getByRole('tab', { name: 'Changes' }).click();
    return [details(page, '.hunk'), cell(page, 'Save'), details(page, '.cells')];
  },
};

const cell = (page: Page, name: string): Locator => page.getByRole('banner').getByRole('button', { name, exact: true });
const details = (page: Page, selector: string): Locator => page.locator('.window.right').locator(selector).first();

async function chooseAircraft(page: Page, callsign: string): Promise<void> {
  await page.locator('.scenario select').selectOption(SCENARIO);
  await page.locator('.planes button', { hasText: callsign }).click();
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

async function boxOf(page: Page, part: Part): Promise<Box> {
  if ('lat' in part) {
    const [x, y] = await pixel(page, part);
    return { x: x - 10, y: y - 10, width: 20, height: 20 };
  }
  const elements = Array.isArray(part) ? (part as readonly Locator[]) : [part as Locator];
  const boxes = await Promise.all(elements.map(async (element) => (await element.boundingBox()) ?? Promise.reject(new Error(`${element} can’t be seen.`))));
  const [x, y] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))];
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y };
}

/** Runs in the page. A number sits where it hides the least: just below what is at the top, or on the edge nearest to the middle. */
function putNumbers(boxes: Box[]): void {
  const layer = document.createElement('div');
  layer.popover = 'manual';
  layer.style.cssText = 'inset:0;width:100vw;height:100vh;padding:0;border:0;background:none;overflow:hidden;pointer-events:none';
  const add = (css: string, text = '') => {
    const part = document.createElement('div');
    part.style.cssText = `position:absolute;box-sizing:border-box;${css}`;
    part.textContent = text;
    layer.append(part);
  };
  const fromMiddle = ([x, y]: number[]) => Math.hypot(x - innerWidth / 2, y - innerHeight / 2);
  const size = 24;
  for (const [i, { x, y, width, height }] of boxes.entries()) {
    add(`left:${x}px;top:${y}px;width:${width}px;height:${height}px;border:2px solid #ff8c1a;border-radius:4px`);
    const edges = [[x + width / 2, y], [x + width / 2, y + height], [x, y + height / 2], [x + width, y + height / 2]];
    const isAtTop = y + height < 90;
    const [left, top] = isAtTop ? [x + width / 2, y + height + size / 3] : edges.sort((a, b) => fromMiddle(a) - fromMiddle(b))[0];
    add(`left:${left - size / 2}px;top:${top - size / 2}px;width:${size}px;height:${size}px;border-radius:50%;background:#ff8c1a;color:#000;font:bold 15px/${size}px sans-serif;text-align:center`, String(i + 1));
  }
  document.body.append(layer);
  layer.showPopover();
}

mkdirSync(OUT, { recursive: true });
const session = await start();
for (const [name, prepare] of Object.entries(PICTURES)) {
  const { page } = await newPage(session, { width: 1180, height: 680, scale: 2 });
  await openFolder(page, PACKAGE);
  await settle(page);
  const parts = await prepare(page);
  await settle(page);
  await page.evaluate(putNumbers, await Promise.all(parts.map((part) => boxOf(page, part))));
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'webp', quality: 85 });
  writeFileSync(join(OUT, `${name}.webp`), Buffer.from(data, 'base64'));
  await page.context().close();
}
await session.close();
