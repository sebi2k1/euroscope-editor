import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import type { LatLon } from '../../src/core/geo/coords.ts';
import { latin1, textOf } from '../helpers.ts';
import { ASR, at, ESE, FILES, newPage, openFolder, openScreen, openSingle, pixel, putFiles, SCT, type Session, settle, start } from './browser.ts';

/** The maps that TopSky draws: control zone, extended centrelines and more. */

let session: Session;
before(async () => {
  session = await start();
});
after(() => session.close());

const line = (lat: string) => `LINE:${lat}:E005.24.30.000:${lat}:E005.25.30.000`;
const [ZONE, CENTRE, POINTS] = ['N055.12.30.000', 'N055.12.33.000', 'N055.12.36.000'];
const MAPS = ['COLORDEF:Own:0:200:0', 'MAP:D(CTR)', 'FOLDER:EDZZ', 'ACTIVE:1', 'COLOR:Active_Map', 'STYLE:Solid:5', line(ZONE)]
  .concat('MAP:CTRLINES', 'FOLDER:EDZZ', 'ACTIVE:1', 'ASRDATA:TWR', 'COLOR:Active_Map', 'STYLE:Solid:5', line(CENTRE))
  .concat('MAP:VFR', 'FOLDER:EDZZ', 'COLOR:Own', 'STYLE:Solid:5', line(POINTS))
  .concat('MAP:D(CTR)', 'FOLDER:EDYY', 'ACTIVE:1', 'COLOR:Own', 'LINE:N050.00.00.000:E010.00.00.000:N050.10.00.000:E010.00.00.000', 'NOSUCHLINE:1', '')
  .join('\r\n');
const SMR = 'EDZZ/ASR/EDZZ_SMR.asr';
const BARE = 'EDZZ/ASR/EDZZ_BARE.asr';
const PLUGIN = (look: string) => `EDZZ/Plugins/${look}/TopSkyMaps.txt`;
const settings = (color: string) => latin1(`Color_Active_Map=${color}\r\n`);
const PACKAGE = {
  ...FILES,
  [SMR]: latin1(`${textOf(FILES[ASR]).replace('Standard ES radar screen', 'Ground Radar display')}\r\nPLUGIN:TopSky plugin:ShowMapData:FLOOR\r\n`),
  [BARE]: latin1(`${textOf(FILES[ASR])}\r\nPLUGIN:TopSky plugin:NoDraw:1\r\n`),
  'EDZZ/TWR Day.prf': latin1('Plugins\tPlugin0\t\\EDZZ\\Plugins\\DAY\\TopSky.dll\r\n'),
  'EDZZ/TWR Night.prf': latin1('Plugins\tPlugin0\t\\EDZZ\\Plugins\\NIGHT\\TopSky.dll\r\n'),
  [PLUGIN('DAY')]: latin1(MAPS),
  'EDZZ/Plugins/DAY/TopSkySettings.txt': settings('10,20,30'),
  [PLUGIN('NIGHT')]: latin1(MAPS),
  'EDZZ/Plugins/NIGHT/TopSkySettings.txt': settings('200,100,0'),
};

const section = (page: Page) => page.locator('section', { has: page.getByRole('heading', { name: 'TopSky' }) });
const box = (page: Page, name: string) => section(page).getByRole('checkbox', { name, exact: true });
/** What is ticked, of all that is listed. */
const ticks = async (page: Page) => {
  await settle(page);
  return section(page).locator('li').evaluateAll((all) => all.map((li) => `${li.querySelector('input')!.checked ? '+' : '-'} ${li.textContent}`));
};
/** Waits until the map has a colour at a place. The files of the plugin are read a moment later than the others. */
async function becomes(page: Page, lat: string, color: string): Promise<void> {
  for (let i = 0; i < 40 && (await colorAt(page, lat)) !== color; i++) await page.waitForTimeout(50);
  assert.equal(await colorAt(page, lat), color);
}
/** The colour of the map at a place. */
async function colorAt(page: Page, lat: string): Promise<string> {
  const [x, y] = await pixel(page, at(lat, 'E005.25.00.000'));
  return page.locator('.map canvas').first().evaluate((canvas: HTMLCanvasElement, [x, y]) => {
    const from = canvas.getBoundingClientRect();
    const scale = canvas.width / from.width;
    return canvas.getContext('2d')!.getImageData(Math.round((x - from.left) * scale), Math.round((y - from.top) * scale), 1, 1).data.slice(0, 3).join();
  }, [x, y]);
}

test('TopSky’s maps show as in EuroScope, and what is switched stays on every screen', async () => {
  const { page, errors, requests } = await newPage(session);
  await openFolder(page, PACKAGE);
  await openScreen(page, ASR);
  await section(page).getByRole('button', { name: 'EDZZ, show the list' }).click();
  // The night profile comes first. On a radar screen, the maps that switch themselves on are there.
  assert.deepEqual(await ticks(page), ['+ D(CTR)', '+ CTRLINES', '- VFR']);
  assert.deepEqual([await colorAt(page, ZONE), await colorAt(page, CENTRE)], ['200,100,0', '200,100,0']);
  assert.equal(await box(page, 'EDYY').count(), 0, 'nothing of it is near');
  await section(page).getByText('1 item not drawn').waitFor();
  await openScreen(page, BARE);
  assert.deepEqual(await ticks(page), ['- D(CTR)', '- CTRLINES', '- VFR'], 'the plugin draws nothing on this one');

  // This screen leaves out what isn't for the ground.
  await openScreen(page, SMR);
  assert.deepEqual(await ticks(page), ['+ D(CTR)', '- CTRLINES', '- VFR']);
  assert.notEqual(await colorAt(page, CENTRE), '200,100,0');
  await box(page, 'CTRLINES').check();
  await box(page, 'VFR').check();
  await box(page, 'D(CTR)').uncheck();
  const shown = ['- D(CTR)', '+ CTRLINES', '+ VFR'];
  assert.deepEqual(await ticks(page), shown);
  assert.deepEqual([await colorAt(page, CENTRE), await colorAt(page, POINTS)], ['200,100,0', '0,200,0']);
  assert.notEqual(await colorAt(page, ZONE), '200,100,0');

  // Another screen, another profile and the plain map leave that as it is.
  await openScreen(page, ASR);
  assert.deepEqual(await ticks(page), shown);
  await page.locator('.picker-field.profile select').selectOption('EDZZ/TWR Day.prf');
  await becomes(page, CENTRE, '10,20,30');
  assert.deepEqual(await ticks(page), shown);
  await openScreen(page, '');
  assert.deepEqual(await ticks(page), shown);

  await page.getByRole('button', { name: 'List only what is near EDZZ' }).click();
  assert.equal(await box(page, 'EDYY').isChecked(), false, 'the plain map shows only what is asked for');
  assert.deepEqual([errors, requests], [[], []]);
  await page.context().close();
});

test('without a profile one chooses whose maps to see, and one file can be added later', async () => {
  const { page, errors } = await newPage(session);
  const files = { [ESE]: FILES[ESE], [SCT]: FILES[SCT] };
  await openFolder(page, files);
  await settle(page);
  assert.equal(await section(page).count(), 0);
  await openFolder(page, { [PLUGIN('DAY')]: latin1(MAPS), [PLUGIN('NIGHT')]: latin1(MAPS.replace('MAP:VFR', 'MAP:VFR at night')) });
  const source = section(page).getByLabel('TopSky map file');
  await source.waitFor();
  assert.deepEqual(await source.locator('option').allTextContents(), ['DAY', 'NIGHT']);
  await source.selectOption('EDZZ/Plugins/NIGHT');
  await section(page).getByRole('button', { name: 'EDZZ, show the list' }).click();
  await box(page, 'VFR at night').check();
  // Without TopSky's settings, its colours aren't known.
  assert.equal(await colorAt(page, POINTS), '0,200,0');
  await box(page, 'EDZZ').check();
  assert.equal(await colorAt(page, ZONE), '136,136,136');
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('a file that is opened by itself takes the place of the one in use, whatever the profile says', async () => {
  const { page, errors } = await newPage(session);
  const add = async (name: string, bytes: Uint8Array) => {
    await putFiles(page, { [name]: bytes });
    await openSingle(page, name);
    await settle(page);
    await openScreen(page, ASR);
  };
  await openFolder(page, { ...PACKAGE, 'EDZZ/Plain.prf': latin1('Settings\tLastFile\tnone\r\n') });
  await openScreen(page, ASR);
  await becomes(page, ZONE, '200,100,0');
  await add('TopSkySettings.txt', settings('0,0,250'));
  await becomes(page, ZONE, '0,0,250');

  await page.locator('.picker-field.profile select').selectOption('EDZZ/Plain.prf');
  await section(page).waitFor({ state: 'detached' });
  const own = MAPS.replace('MAP:VFR', 'MAP:FREQ').replace('MAP:CTRLINES', 'MAP:FREQ');
  await add('TopSkyMaps.txt', latin1(own));
  await section(page).getByRole('button', { name: 'EDZZ, show the list' }).click();
  // Two maps with the same name are still two.
  await box(page, 'FREQ').last().check();
  assert.deepEqual(await ticks(page), ['+ D(CTR)', '+ FREQ', '+ FREQ']);
  await box(page, 'FREQ').first().uncheck();
  assert.deepEqual(await ticks(page), ['+ D(CTR)', '- FREQ', '+ FREQ']);
  assert.deepEqual(errors, []);
  await page.context().close();
});

type Rgb = readonly [number, number, number];
type Pixels = readonly [number, number];
const [LINE, INSIDE, PART]: Rgb[] = [[0, 255, 255], [255, 0, 255], [255, 128, 0]];

/** How much of a small square on the map has a colour, some pixels to the right of a place and below it. Edges are paler and count too. */
async function shareOf(page: Page, color: Rgb, place: LatLon, [right, down]: Pixels): Promise<number> {
  const [x, y] = await pixel(page, place);
  return page.locator('.map canvas').first().evaluate((canvas: HTMLCanvasElement, { x, y, color }) => {
    const { left, top } = canvas.getBoundingClientRect();
    const { data } = canvas.getContext('2d')!.getImageData(Math.round(x - left) - 4, Math.round(y - top) - 4, 8, 8);
    const pixels = Array.from({ length: 64 }, (_, i) => data.slice(4 * i, 4 * i + 3));
    return pixels.filter((rgb) => color.every((part, i) => rgb[i] > 100 === part > 100)).length / 64;
  }, { x: x + right, y: y + down, color });
}

test('whatever the files of a plugin can draw is at its place, in its colour', async () => {
  const [SIGN, SQUARE, WORDS, HATCHED, HALF, CLOSE] = ['24.20', '24.45', '25.10', '25.35', '26.00', '23.50'].map((minutes) => `N055.12.15.000:E005.${minutes}.000`);
  const placeOf = (text: string): LatLon => at(...(text.split(':') as [string, string]));
  const squareAt = (text: string) => {
    const { lat, lon } = placeOf(text);
    return [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([up, right]) => `COORD:${(lat + up * 0.0006).toFixed(6)}:${(lon + right * 0.001).toFixed(6)}`);
  };
  const maps = [`COLORDEF:Line:${LINE.join(':')}`, `COLORDEF:Inside:${INSIDE.join(':')}`, `COLORDEF:Part:${PART.join(':')}`]
    .concat('MAP:All', 'FOLDER:EDZZ', 'ACTIVE:1', 'COLOR:Line:Inside')
    .concat(`SYMBOL:SIGN:${SIGN}`, `SYMBOL:NOSUCH:${SQUARE}`, 'FONTSIZE:=:24', `TEXT/LT:${WORDS}:MMM`)
    .concat(squareAt(HATCHED), 'COORDPOLY:E5', squareAt(HALF), 'COORDPOLY:50')
    .concat('COLOR:Part', 'SCTFILEDATA/MONO:REGIONS\\EDZZ Buildings', 'SCTFILEDATA/MONO:GEO\\EDZZ Markings', 'SCTFILEDATA/MONO:FREETEXT\\EDZZ STAND\\G1')
    .concat('COLOR:Line', 'ZOOM:2000', `SYMBOL:NOSUCH:${CLOSE}`, '');
  const symbols = ['SYMBOL:SIGN', 'POLYGON:-8:0:0:-8:8:0:0:8', 'FILLRECT:10:-8:20:8', 'FILLARC:-20:0:8:0:360', 'MOVETO:-8:20', 'LINETO:8:20', 'ARC:0:-20:6:0:180', ''];
  const { page, errors } = await newPage(session);
  await openFolder(page, { ...FILES, 'EDZZ/Plugins/DAY/TopSkyMaps.txt': latin1(maps.join('\r\n')), 'EDZZ/Plugins/DAY/TopSkySymbols.txt': latin1(symbols.join('\r\n')) });
  await openScreen(page, ASR);
  // It would lie on top of the geo lines.
  await page.getByRole('button', { name: 'Ground network' }).click();
  const drawn: [what: string, color: Rgb, place: string, beside: Pixels, least: number, most: number][] = [
    ['polygon of a symbol', INSIDE, SIGN, [0, 0], 0.9, 1],
    ['its rectangle', INSIDE, SIGN, [15, 0], 0.9, 1],
    ['its disc', INSIDE, SIGN, [-20, 0], 0.9, 1],
    ['its line', LINE, SIGN, [0, 20], 0.1, 0.3],
    ['the upper half of a circle', LINE, SIGN, [0, -26], 0.1, 0.4],
    ['not the lower half', LINE, SIGN, [0, -14], 0, 0],
    ['square for an unknown symbol', LINE, SQUARE, [0, 0], 0.2, 0.6],
    ['text to the right of its place and below', LINE, WORDS, [20, 12], 0.1, 0.9],
    ['not to the left and above', LINE, WORDS, [-10, -10], 0, 0],
    ['hatched area', INSIDE, HATCHED, [0, 0], 0.1, 0.8],
    ['half transparent area', INSIDE, HALF, [0, 0], 1, 1],
    ['region', PART, 'N055.11.52.000:E005.25.23.000', [0, 0], 1, 1],
    ['geo line', PART, 'N055.12.03.000:E005.25.31.600', [0, 0], 0.1, 0.4],
    ['free text', PART, 'N055.11.53.068:E005.24.59.546', [0, 0], 0.1, 0.9],
    ['not what is for a closer look', LINE, CLOSE, [0, 0], 0, 0],
  ];
  for (const [what, color, place, beside, least, most] of drawn) {
    const share = await shareOf(page, color, placeOf(place), beside);
    assert.ok(share >= least && share <= most, `${what}: ${share}`);
  }
  await page.mouse.move(...(await pixel(page, placeOf(CLOSE))));
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -400);
  assert.ok((await shareOf(page, LINE, placeOf(CLOSE), [0, 0])) > 0.2);
  assert.deepEqual(errors, []);
  await page.context().close();
});
