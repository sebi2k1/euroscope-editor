import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { routeText } from '../../src/core/scenario/scenario.ts';
import { parkedAt } from '../../src/core/traffic/parking.ts';
import { latin1, openScenario, textOf } from '../helpers.ts';
import { between, click, drag, ESE, FILES, newPage, now, opened, openFolder, openMenu, openSingle, putFiles, readFile, save, SCT, type Session, setField, settle, start } from './browser.ts';
import { ALL, changed, openTraffic, picker, plane, point, row, SCENARIO, taxis } from './traffic.ts';

/** Scenario files: opening, copying, starting and saving them. */

let session: Session;
before(async () => {
  session = await start();
});
after(() => session.close());

test('a package opens with its scenarios, and choosing one changes nothing', async () => {
  const { page, errors, requests } = await opened(session, ALL);
  assert.deepEqual(await picker(page).locator('option').allTextContents(), ['–', 'EDZZ_TWR_26']);
  await page.getByRole('button', { name: 'Draw a taxiway' }).waitFor();
  await picker(page).selectOption(SCENARIO);
  await page.getByText('EDZZ · 7 aircraft · 9 min').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Draw a taxiway' }).count(), 0);
  assert.deepEqual(await row(page, 'MUS7').locator('span').allTextContents(), ['MUS7', '4′', 'B738', 'OSTRA1W', 'EDZF']);
  assert.deepEqual(await row(page, 'XMP20K').locator('span').allTextContents(), ['XMP20K', '6′', 'AT76', 'SUDEN1W', 'EDZH']);
  for (const tab of ['Setup', 'Checks', 'Changes', 'Traffic']) await page.getByRole('tab', { name: tab }).click();
  await page.locator('.map').focus();
  await page.keyboard.press('f');
  await page.keyboard.press('f');
  await picker(page).selectOption('');
  await page.getByRole('button', { name: 'Draw a taxiway' }).waitFor();
  await page.locator('[aria-label="Save"][aria-disabled]').waitFor();
  assert.deepEqual([errors, requests], [[], []]);
  await page.context().close();
});

test('without the ground layout of its airport a scenario can only be looked at', async () => {
  const { page } = await newPage(session);
  await openFolder(page, { [SCENARIO]: ALL[SCENARIO] });
  // A single scenario without a sector file is shown right away.
  await page.getByText('EDZZ · 7 aircraft · 9 min').waitFor();
  await page.locator('.window.right').getByText('Needs the ground layout of EDZZ').waitFor();
  await page.locator('.time-bar').getByText('Needs the ground layout of EDZZ').waitFor();
  await page.locator('[aria-label="Add a departure"][aria-disabled]').waitFor();
  await row(page, 'MUS7').click();
  assert.equal(await page.getByLabel('Callsign').isDisabled(), true);
  await page.locator('.map').focus();
  await page.keyboard.press('Delete');
  await page.getByRole('alert').getByText('needs the ground layout of EDZZ').waitFor();
  await settle(page);
  await drag(page, plane('MUS7'), [40, 40]);
  assert.equal(await page.locator('[aria-label="Save"][aria-disabled]').count(), 1, 'nothing changed');
  // It comes with the package, and then everything works.
  await openFolder(page, ALL);
  await page.getByRole('button', { name: 'Add a departure' }).click();
  await page.getByRole('heading', { name: 'New departure' }).waitFor();
  assert.equal(await page.getByText('Needs the ground layout').count(), 0);
  await page.context().close();
});

/** Answers the next dialog for a new file with this path in the browser's private file system, or cancels it. */
const answerSave = (page: Page, path: string | null) =>
  page.evaluate((path) => {
    const w = window as unknown as { showSaveFilePicker: (o: { suggestedName: string }) => Promise<unknown>; suggested?: string };
    w.showSaveFilePicker = async (o) => {
      w.suggested = o.suggestedName;
      if (path === null) throw new DOMException('', 'AbortError');
      const parts = path.split('/');
      let folder = await navigator.storage.getDirectory();
      for (const name of parts.slice(0, -1)) folder = await folder.getDirectoryHandle(name);
      return folder.getFileHandle(parts[parts.length - 1], { create: true });
    };
  }, path);

test('a scenario goes on under another name, and the old one stays as it was', async () => {
  const page = await openTraffic(session);
  await row(page, 'MUS7').click();
  await setField(page, 'Start minute', '7');
  await page.locator('.map').focus();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Go on under another name' }).click();
  await page.getByRole('heading', { name: 'EDZZ_TWR_26 2' }).waitFor();
  assert.deepEqual(await picker(page).locator('option').allTextContents(), ['–', 'EDZZ_TWR_26', 'EDZZ_TWR_26 2 *']);
  await answerSave(page, null);
  await saveNew(page);
  assert.equal(await picker(page).locator('option', { hasText: '*' }).count(), 1, 'cancelled, so it isn’t saved');
  assert.equal(await page.evaluate(() => (window as unknown as { suggested: string }).suggested), 'EDZZ_TWR_26 2.txt');
  await answerSave(page, 'EDZZ/Scenarios/Evening.txt');
  await save(page);
  assert.deepEqual(await readFile(page, SCENARIO), ALL[SCENARIO], 'the old file is untouched');
  assert.equal(await now(page, 'EDZZ/Scenarios/Evening.txt'), textOf(ALL[SCENARIO]).replace('START:4', 'START:7'));
  assert.deepEqual(await picker(page).locator('option').allTextContents(), ['–', 'EDZZ_TWR_26', 'Evening']);
  // Undo still works in the copy, and the old one can be opened again as it is on disk.
  await page.getByRole('button', { name: 'Undo' }).click();
  await save(page);
  assert.equal(await now(page, 'EDZZ/Scenarios/Evening.txt'), textOf(ALL[SCENARIO]));
  await picker(page).selectOption(SCENARIO);
  assert.equal(await row(page, 'MUS7').locator('span').nth(1).textContent(), '4′');
  await page.context().close();
});

const saveNew = async (page: Page) => {
  await page.getByRole('banner').getByRole('button', { name: 'Save', exact: true }).click();
  await settle(page);
};

test('an empty scenario begins with the runways and grows from there', async () => {
  const { page, errors } = await opened(session);
  assert.equal(await picker(page).count(), 0);
  await openMenu(page, 'New scenario');
  await page.getByText('Set the elevation of EDZZ first.').waitFor();
  await setField(page, 'Elevation of the airport', '3');
  await page.getByRole('button', { name: 'Add a departure' }).click();
  await page.getByRole('radio', { name: 'Runway 26' }).check();
  await page.getByLabel('SID').selectOption({ label: 'OSTRA1W' });
  await setField(page, 'Callsign', 'abc123');
  await click(page, taxis.find((t) => t.end === 'G6')!.pts[1]);
  await page.getByRole('heading', { name: 'ABC123' }).waitFor();
  await setField(page, 'Destination', 'edzf');
  await page.getByRole('button', { name: 'Add an arrival' }).click();
  await page.getByLabel('STAR and runway').selectOption({ label: 'SUDEN1W · 26' });
  await setField(page, 'Callsign', 'ABC9');
  await click(page, between(point('ZZ411'), point('ZZ412'), 0.5));
  await page.getByRole('heading', { name: 'ABC9' }).waitFor();
  await answerSave(page, 'EDZZ/New.txt');
  await save(page);
  const { now: scenario, plane: at } = openScenario(await now(page, 'EDZZ/New.txt'));
  const s = scenario();
  assert.deepEqual([s.bad, s.altitude?.feet, s.ils.map((i) => i.runway).sort()], [[], 3, ['08', '26']]);
  const [dep, arr] = [at('ABC123'), at('ABC9')];
  assert.deepEqual([dep.altitude, dep.plan?.from, dep.plan?.to, routeText(dep.route!)], [3, 'EDZZ', 'EDZF', 'ZZ261 ZZ264 OSTRA']);
  assert.equal(parkedAt(dep, taxis)?.piece.end, 'G6');
  assert.deepEqual([arr.plan?.to, routeText(arr.route!)], ['EDZZ', 'ZZ412 ZZ413 ZZ414 ZZ415 ILS26']);
  assert.ok(arr.altitude > 2000);
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('where the browser can’t ask for a place, a new scenario is downloaded', async () => {
  const page = await openTraffic(session);
  await page.evaluate(() => delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker);
  await page.getByRole('button', { name: 'Go on under another name' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('banner').getByRole('button', { name: 'Download', exact: true }).click()]);
  assert.equal(file.suggestedFilename(), 'EDZZ_TWR_26 2.txt');
  await page.getByText('Put it in your package folder.').waitFor();
  await page.context().close();
});

test('a scenario that has changed on disk is shown as it is now', async () => {
  const page = await openTraffic(session);
  assert.equal(await row(page, 'MUS7').locator('span').nth(3).textContent(), 'OSTRA1W');
  await openFolder(page, changed(['ZZ261 ZZ264 OSTRA/5000 MITTA FERNA', 'ZZ261 ZZ263 NORDA MITTA FERNA']));
  await page.locator('.planes button', { hasText: 'NORDA1W' }).click();
  await page.getByRole('heading', { name: 'MUS7' }).waitFor();
  assert.equal(await page.getByLabel('SID').locator('option:checked').textContent(), 'NORDA1W');
  await page.context().close();
});

test('a new scenario that takes the file of an open one doesn’t drop that one', async () => {
  const OTHER = 'EDZZ/Scenarios/Other.txt';
  const page = await openTraffic(session, { ...ALL, [OTHER]: latin1(textOf(ALL[SCENARIO]).replace('START:9', 'START:19')) });
  const names = () => picker(page).locator('option').allTextContents();
  const copy = async () => {
    await page.getByRole('button', { name: 'Go on under another name' }).click();
    await page.getByRole('heading', { name: 'EDZZ_TWR_26 2' }).waitFor();
  };
  await copy();
  await answerSave(page, OTHER);
  await saveNew(page);
  await page.getByText('What Other.txt was before is still open as Other 2.txt.').waitFor();
  assert.deepEqual(await names(), ['–', 'EDZZ_TWR_26', 'Other', 'Other 2 *']);
  assert.deepEqual(await readFile(page, OTHER), ALL[SCENARIO]);
  await picker(page).selectOption({ label: 'Other 2 *' });
  assert.equal(await row(page, 'MUS31').locator('span').nth(1).textContent(), '19′', 'with all that it had');
  await page.context().close();
});

test('new files with the same name in different folders stay apart', async () => {
  const { page } = await newPage(session);
  await putFiles(page, { ...ALL, 'Elsewhere/readme.txt': latin1('') });
  // Only one folder is open, but the dialog for new files also reaches the others.
  await page.evaluate(() => {
    (window as unknown as { showDirectoryPicker: () => Promise<unknown> }).showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('EDZZ');
  });
  await page.getByRole('button', { name: 'Open a package folder' }).click();
  await picker(page).selectOption('Scenarios/EDZZ_TWR_26.txt');
  for (const path of ['EDZZ/Scenarios/Evening.txt', 'Evening.txt', 'Elsewhere/Evening.txt']) {
    await page.getByRole('button', { name: 'Go on under another name' }).click();
    await answerSave(page, path);
    await save(page);
    assert.deepEqual(await readFile(page, path), ALL[SCENARIO]);
  }
  assert.deepEqual((await picker(page).locator('option').allTextContents()).sort(), ['Evening', 'Scenarios/EDZZ_TWR_26', 'Scenarios/Evening', '–', '…/Evening']);
  await page.context().close();
});

test('a dialog that the browser doesn’t show keeps no other file from being saved', async () => {
  const page = await openTraffic(session);
  await row(page, 'MUS7').click();
  await setField(page, 'Start minute', '7');
  await page.locator('.map').focus();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'New scenario' }).click();
  await page.getByRole('heading', { name: 'EDZZ' }).first().waitFor();
  // The click was too long ago: another one is asked for.
  await page.evaluate(() => Object.defineProperty(navigator, 'userActivation', { value: { isActive: false } }));
  await answerSave(page, 'EDZZ/Scenarios/Fresh.txt');
  await saveNew(page);
  await page.getByText('Choose where it goes.').waitFor();
  await page.getByRole('button', { name: 'Not now' }).click();
  await page.locator('.toast', { hasText: 'Saved EDZZ_TWR_26.txt.' }).waitFor();
  assert.ok((await now(page, SCENARIO)).includes('START:7'));
  await saveNew(page);
  await page.getByRole('button', { name: 'Choose…' }).click();
  await page.locator('.toast', { hasText: 'Saved Fresh.txt.' }).waitFor();
  assert.ok((await now(page, 'EDZZ/Scenarios/Fresh.txt')).startsWith('PSEUDOPILOT:ALL'));
  // Without any dialog the file is at least downloaded.
  await page.getByRole('button', { name: 'New scenario' }).click();
  await page.evaluate(() => {
    (window as unknown as { showSaveFilePicker: () => Promise<never> }).showSaveFilePicker = () => Promise.reject(new DOMException('', 'SecurityError'));
  });
  await saveNew(page);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Choose…' }).click()]);
  assert.match(file.suggestedFilename(), /^EDZZ.*\.txt$/);
  await page.context().close();
});

test('single files with the same name from different folders stay apart', async () => {
  const { page } = await newPage(session);
  const [a, b] = [textOf(ALL[SCENARIO]), textOf(ALL[SCENARIO]).replaceAll('MUS7', 'ABC7')].map(latin1);
  await putFiles(page, { 'A/TWR.txt': a, 'B/TWR.txt': b });
  await openSingle(page, 'A/TWR.txt');
  await row(page, 'MUS7').waitFor();
  await openSingle(page, 'B/TWR.txt');
  await row(page, 'ABC7').waitFor();
  assert.deepEqual(await picker(page).locator('option').allTextContents(), ['–', '…/TWR', 'TWR']);
  // Opened again it is still the same file.
  await openSingle(page, 'A/TWR.txt');
  await row(page, 'MUS7').waitFor();
  assert.equal(await picker(page).locator('option').count(), 3);
  await page.context().close();
});

test('a single file from a folder that was open before isn’t taken for one of the folder that is', async () => {
  const { page } = await newPage(session);
  const [a, b] = [textOf(ALL[SCENARIO]), textOf(ALL[SCENARIO]).replaceAll('MUS7', 'ABC7')].map(latin1);
  await putFiles(page, { 'A/TWR.txt': a, 'A/EDZZ.ese': FILES[ESE], 'A/EDZZ.sct': FILES[SCT], 'B/TWR.txt': b, 'B/EDZZ.ese': FILES[ESE], 'B/EDZZ.sct': FILES[SCT] });
  const openOne = async (name: string) => {
    await page.evaluate((name) => {
      (window as unknown as { showDirectoryPicker: () => Promise<unknown> }).showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(name);
    }, name);
    const first = page.getByRole('button', { name: 'Open a package folder' });
    if (await first.isVisible()) await first.click();
    else await openMenu(page, 'Package folder…');
    await picker(page).waitFor();
    await settle(page);
  };
  await openOne('A');
  await openOne('B');
  await picker(page).selectOption('TWR.txt');
  await row(page, 'ABC7').click();
  await setField(page, 'Start minute', '7');
  await openSingle(page, 'A/TWR.txt');
  await row(page, 'MUS7').waitFor();
  assert.deepEqual(await picker(page).locator('option').allTextContents(), ['–', '…/TWR', 'TWR *']);
  await openSingle(page, 'B/TWR.txt');
  await row(page, 'ABC7').getByText('7′').waitFor();
  assert.equal(await picker(page).locator('option').count(), 3, 'the changed one is still the same file');
  await page.context().close();
});

test('a text that can’t be read is named, and keeps nothing else from opening', async () => {
  const { page } = await newPage(session);
  await page.evaluate(() => {
    const read = Blob.prototype.text;
    Blob.prototype.text = function (this: Blob) {
      return this.size === 5 ? Promise.reject(new DOMException('', 'NotReadableError')) : read.call(this);
    };
  });
  await putFiles(page, { 'log.txt': latin1('12345') });
  await openSingle(page, 'log.txt');
  await page.getByRole('alert').getByText('Can’t be read: log.txt').waitFor();
  await openFolder(page, { ...ALL, 'EDZZ/log.txt': latin1('12345') });
  await page.getByRole('status').getByText(/^Can’t be read: .*EDZZ\/log\.txt/).waitFor();
  await page.getByRole('tab', { name: 'Changes' }).click();
  await page.getByRole('button', { name: 'Compare with original files' }).click();
  await page.getByRole('alert').getByText('Can’t be read: log.txt').waitFor();
  assert.deepEqual(await picker(page).locator('option').allTextContents(), ['–', 'EDZZ_TWR_26']);
  await page.context().close();
});
