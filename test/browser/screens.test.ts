import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { changedLines, latin1, textOf } from '../helpers.ts';
import { ASR, ESE, FILES, now, opened, openScreen, openSingle, putFiles, save, screenOf, SCT, sct, type Session, settle, start, viewOf } from './browser.ts';

/** Screens, profiles and their colours, and the maps of Ground Radar. */

let session: Session;
before(async () => {
  session = await start();
});
after(() => session.close());

const airport = (page: Page) => page.locator('.picker-field.airport select').inputValue();
const PROFILE = (look: string, keys: string) => latin1(`Settings\tSettingsfileSYMBOLOGY\t\\EDZZ\\Settings\\${look}\\Symbology.txt\r\nPlugins\tPlugin0\t\\EDZZ\\Plugins\\${look}\\GRplugin.dll\r\n${keys}`);
const SYMBOLOGY = (color: number) => latin1(`SYMBOLOGY\r\nSector:inactive sector background:${color}:3.5:0:0:7\r\n`);
const MAPS = (name: string) => latin1(`MAP:${name}\r\nFOLDER:Layout\r\nAIRPORT:EDZZ\r\nACTIVE:1\r\nCOORDTYPE:OTHER:REGION\r\nCOORD:N055.12.00.000:E005.24.00.000\r\nCOORD:N055.12.09.000:E005.24.00.000\r\nCOORD:N055.12.09.000:E005.25.00.000\r\n`);
const GROUND = latin1(textOf(FILES[ASR]).replace('Standard ES radar screen', 'Ground Radar display').replace('NeedRadarContent:1', 'NeedRadarContent:0') + '\r\nPLUGIN:Ground Radar plugin:GroundMode:EDZZ\r\n');

/** A screen of the Ground Radar plugin, which shows nothing of the sector file. */
const radarScreen = (code: string) => latin1(`DisplayTypeName:Ground Radar display\r\nDisplayTypeNeedRadarContent:0\r\nDisplayRotation:20\r\nPLUGIN:Ground Radar plugin:GroundMode:${code}\r\n`);

test('a screen sets layers, view and rotation, and takes over changed layers', async () => {
  const { page } = await opened(session);
  await openScreen(page, ASR);
  assert.equal((await viewOf(page))[3], 10);
  await page.getByRole('button', { name: 'Geo lines, show the list' }).click();
  await page.getByLabel('EDZZ Holding').uncheck();
  assert.equal(await page.locator('.delta').textContent(), '1 off');
  await page.getByRole('button', { name: 'Store the layers in the screen' }).click();
  await save(page);
  assert.equal(await now(page, ASR), textOf(FILES[ASR]).replace('Geo:EDZZ Holding:\r\n', ''));
  await page.context().close();
});

test('a view stored in a screen comes back with it', async () => {
  const { page } = await opened(session);
  await openScreen(page, ASR);
  await page.getByLabel('Rotation').fill('35');
  await page.keyboard.press('Enter');
  await page.locator('.map').hover({ position: { x: 300, y: 300 } });
  await page.mouse.wheel(0, -400);
  await settle(page);
  const view = await viewOf(page);
  await page.getByRole('button', { name: 'Store this view in the screen' }).click();
  await save(page);
  const changes = changedLines(textOf(FILES[ASR]), await now(page, ASR));
  assert.deepEqual(changes.map((line) => line.split(':')[0]), ['-DisplayRotation', '+DisplayRotation', '-WINDOWAREA', '+WINDOWAREA']);
  await openScreen(page, '');
  assert.equal((await viewOf(page))[3], 0);
  await openScreen(page, ASR);
  const again = await viewOf(page);
  assert.ok(again.every((value, i) => Math.abs(value / view[i] - 1) < 0.001), `${again} is not ${view}`);
  await page.context().close();
});

test('without a profile, the colours and the Ground Radar maps are chosen from those in the folder', async () => {
  const { page } = await opened(session, {
    ...FILES,
    'EDZZ/Settings/DAY/Symbology.txt': SYMBOLOGY(0xdcdcdc),
    'EDZZ/Settings/NIGHT/Symbology.txt': SYMBOLOGY(0x201000),
    'EDZZ/Plugins/DAY/GRpluginMaps.txt': MAPS('Day map'),
    'EDZZ/Plugins/NIGHT/GRpluginMaps.txt': MAPS('Night map'),
  });
  const maps = () => page.locator('.radar .branch li').allTextContents();
  await page.getByRole('button', { name: 'Layout, show the list' }).click();
  for (const [folder, color, map] of [['NIGHT', '#001020', 'Night map'], ['DAY', '#dcdcdc', 'Day map']]) {
    await page.getByLabel('Default colours from').selectOption(`EDZZ/Settings/${folder}/Symbology.txt`);
    await page.getByLabel('Ground Radar map file').selectOption(folder);
    await settle(page);
    assert.deepEqual([await page.getByLabel('Background').inputValue(), await maps()], [color, [map]]);
  }
  await page.context().close();
});

test('a text named after it was placed gets into the screen under that name alone', async () => {
  const { page, errors } = await opened(session);
  await openScreen(page, ASR);
  await page.keyboard.press('x');
  await page.locator('.map').click({ position: { x: 300, y: 300 } });
  await page.getByLabel('Text', { exact: true }).waitFor();
  await page.keyboard.type('G9');
  await page.keyboard.press('Enter');
  await settle(page);
  assert.equal(await page.locator('.delta').textContent(), '1 on');
  // Undoing the name brings back the one before, and undoing the text leaves nothing to store.
  await page.keyboard.press('Control+z');
  assert.equal(await page.locator('.delta').textContent(), '1 on');
  await page.keyboard.press('Control+z');
  assert.equal(await page.locator('.delta').count(), 0);
  await page.keyboard.press('Control+y');
  await page.keyboard.press('Control+y');
  await page.getByRole('button', { name: 'Store the layers in the screen' }).click();
  await save(page);
  const added = (await now(page, ASR)).split('\r\n').filter((l) => !textOf(FILES[ASR]).split('\r\n').includes(l));
  assert.deepEqual(added, ['Free Text:EDZZ Labels\\G9:freetext']);
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('a profile brings its colours, its Ground Radar maps and its screens', async () => {
  const { page, errors } = await opened(session, {
    ...FILES,
    'EDZZ/ASR/EDZZ_SMR.asr': GROUND,
    'EDZZ/TWR Day.prf': PROFILE('DAY', 'ASRFastKeys\t4\t\\EDZZ\\ASR\\EDZZ_GND.asr\r\n'),
    'EDZZ/TWR Night.prf': PROFILE('NIGHT', 'ASRFastKeys\t2\t\\EDZZ\\ASR\\EDZZ_GND.asr\r\nASRFastKeys\t3\t\\EDZZ\\ASR\\EDZZ_SMR.asr\r\n'),
    'EDZZ/Settings/DAY/Symbology.txt': SYMBOLOGY(0xdcdcdc),
    'EDZZ/Settings/NIGHT/Symbology.txt': SYMBOLOGY(0x201000),
    'EDZZ/Plugins/DAY/GRpluginMaps.txt': MAPS('Day map'),
    'EDZZ/Plugins/NIGHT/GRpluginMaps.txt': MAPS('Night map'),
  });
  const profile = page.locator('.picker-field.profile select');
  const background = () => page.getByLabel('Background').inputValue();
  const maps = () => page.locator('.radar .branch li').allTextContents();
  await page.getByRole('button', { name: 'Layout, show the list' }).click();

  // The night profile comes first, and the airport opens the Ground Radar screen that is made for it.
  assert.equal(await profile.inputValue(), 'EDZZ/TWR Night.prf');
  assert.deepEqual([await screenOf(page), await background(), await maps()], ['EDZZ/ASR/EDZZ_SMR.asr', '#001020', ['Night map']]);
  await page.keyboard.press('F1');
  await page.keyboard.press('2');
  await settle(page);
  assert.equal(await screenOf(page), ASR);

  await profile.selectOption('EDZZ/TWR Day.prf');
  await settle(page);
  assert.deepEqual([await background(), await maps()], ['#dcdcdc', ['Day map']]);
  await page.keyboard.press('3');
  await page.locator('.toast', { hasText: 'has no screen on F1 3' }).waitFor();
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('colours can be opened after a package with a profile', async () => {
  const { page } = await opened(session, { ...FILES, 'EDZZ/TWR.prf': latin1('Settings\tSettingsfileSYMBOLOGY\t\\EDZZ\\Symbology.txt\r\n'), 'EDZZ/Symbology.txt': SYMBOLOGY(0x202020) });
  const background = () => page.getByLabel('Background').inputValue();
  assert.equal(await background(), '#202020');
  await putFiles(page, { 'Symbology of mine.txt': SYMBOLOGY(0x000030) });
  await openSingle(page, 'Symbology of mine.txt');
  await page.getByLabel('Default colours from').waitFor();
  assert.equal(await background(), '#300000');
  await page.context().close();
});

test('where a sector file has no regions or lines, the plain map shows the Ground Radar maps', async () => {
  const bare = latin1(textOf(FILES[SCT]).replace(/\[GEO\][^]*?(?=\[)/, '[GEO]\r\n').replace(/\[REGIONS\][^]*?(?=\[|$)/, '[REGIONS]\r\n'));
  const { page } = await opened(session, { [ESE]: FILES[ESE], [SCT]: bare, 'EDZZ/Plugins/GRpluginMaps.txt': MAPS('Ground') });
  assert.equal(await page.locator('.picker-field.screens').count(), 0);
  assert.ok(await page.getByRole('checkbox', { name: 'Layout' }).isChecked());
  await page.context().close();
});

test('an airport whose Ground Radar maps aren’t open shows its plain map', async () => {
  const { page } = await opened(session, { ...FILES, 'EDZZ/ASR/EDZZ_SMR.asr': radarScreen('EDZZ') });
  assert.equal(await screenOf(page), '');
  assert.ok(await page.getByRole('checkbox', { name: 'Regions' }).isChecked());
  await page.context().close();
});

test('a Ground Radar screen without a saved view still leads to its airport', async () => {
  const second = sct.replace('[RUNWAY]\r\n', '[RUNWAY]\r\n09 27 090 270 N054.00.00.000 E004.59.00.000 N054.00.00.000 E005.01.00.000 EDZY\r\n');
  const { page, errors } = await opened(session, { [ESE]: FILES[ESE], [SCT]: latin1(second), 'EDZZ/ASR/EDZY_GND.asr': radarScreen('EDZY'), 'EDZZ/GRpluginMaps.txt': latin1('MAP:X\r\n') });
  assert.equal(await airport(page), 'EDZZ');
  const [, y] = await viewOf(page);
  await page.locator('.picker-field.airport select').selectOption('EDZY');
  await settle(page);
  const [, y2, , rotation] = await viewOf(page);
  assert.deepEqual([await airport(page), await screenOf(page), rotation], ['EDZY', 'EDZZ/ASR/EDZY_GND.asr', 20]);
  assert.ok(Math.abs(y2 - y) > 0.5, 'the map went there');
  assert.deepEqual(errors, []);
  await page.context().close();
});
