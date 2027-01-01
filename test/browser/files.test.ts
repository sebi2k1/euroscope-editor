import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import type { Locator, Page } from 'playwright-core';
import { latin1, textOf } from '../helpers.ts';
import { ALL, SCENARIO } from './traffic.ts';
import { ASR, drop, ESE, ese, exampleShown, FILES, find, folderOnDisk, newPage, now, opened, openFolder, openMenu, openScreen, openSingle, pickNext, putFiles, readFile, save, saveButton, SCT, sct, type Session, setField, start } from './browser.ts';

/** Opening, saving, exporting and applying. */

let session: Session;
let dir: string;
before(async () => {
  session = await start();
  dir = await folderOnDisk();
});
after(async () => {
  await session.close();
  rmSync(dir, { recursive: true });
});

/** Address of the page as people use it, opened from the disk. */
const onDisk = () => pathToFileURL(join(dir, 'editor.html')).href;

async function downloaded(page: Page, button: string, within: Page | Locator = page): Promise<{ name: string; bytes: Uint8Array }> {
  const [download] = await Promise.all([page.waitForEvent('download'), within.getByRole('button', { name: button, exact: true }).click()]);
  return { name: download.suggestedFilename(), bytes: new Uint8Array(readFileSync(await download.path())) };
}

/** A patch for single lines: a part of each, and what comes in its place. */
function patchFor(path: string, text: string, changes: readonly [from: string, to: string][]): string {
  const lines = text.split('\r\n');
  const hunks = changes.flatMap(([from, to]) => {
    const at = lines.findIndex((line) => line.includes(from));
    return [`@@ -${at + 1},1 +${at + 1},1 @@`, `-${lines[at]}`, `+${lines[at].replace(from, to)}`];
  });
  return [`--- a/${path}`, `+++ b/${path}`, ...hunks, ''].join('\n');
}

test('the page works from disk, opens the example and never touches the network', async () => {
  const page = await session.browser.newPage();
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(onDisk());
  page.on('request', (r) => requests.push(r.url()));
  await page.getByRole('button', { name: 'Try the example airport' }).click();
  await exampleShown(page);
  assert.deepEqual([requests, errors], [[], []]);
  // The content policy stops any attempt to send something, not just the ones this app doesn't make.
  assert.equal(await page.evaluate(() => fetch('https://example.com/').then(() => 'sent', () => 'blocked')), 'blocked');
  const image = () =>
    new Promise((done) => {
      const img = new Image();
      img.onload = () => done('sent');
      img.onerror = () => done('blocked');
      img.src = 'https://example.com/x.png';
    });
  assert.equal(await page.evaluate(image), 'blocked');
  await page.close();
});

test('a preview inside another page shows the example and says that it can’t open files', async () => {
  const { page, errors } = await newPage(session);
  const body = '<iframe sandbox="allow-scripts" src="/" width="1300" height="800"></iframe>';
  await page.route('**/outer', (route) => route.fulfill({ contentType: 'text/html', body }));
  await page.goto(`${session.url}outer`);
  const preview = page.frameLocator('iframe');
  await preview.getByText('download this page and open it in Chrome or Edge').waitFor();
  assert.ok(await preview.getByRole('button', { name: 'Open a package folder' }).isDisabled());
  await preview.getByRole('button', { name: 'Try the example airport' }).click();
  await exampleShown(preview);
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('a phone is told that the page needs a desktop browser, whichever way it is held', async () => {
  for (const [width, height] of [[390, 760], [844, 340]]) {
    const context = await session.browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    await page.goto(session.url);
    await page.getByText('Needs a desktop browser').waitFor();
    assert.equal(await page.getByRole('button').count(), 0);
    await context.close();
  }
});

test('a folder dropped on the page opens, and changes that lie in it are not applied by themselves', async () => {
  const { page, errors } = await newPage(session);
  const stray = join(dir, 'EDZZ/old.patch');
  writeFileSync(stray, `--- a/${ESE}\n+++ b/${ESE}\n@@ -1,1 +1,1 @@\n-${ese.split('\r\n')[0]}\n+x\n`);
  await drop(page, join(dir, 'EDZZ'));
  await exampleShown(page);
  assert.equal(await page.locator('.picker-field.screens option').count(), 2);
  await page.getByRole('tab', { name: 'Changes' }).click();
  await page.getByText('No changes yet').waitFor();
  assert.deepEqual(errors, []);
  rmSync(stray);
  await page.context().close();
});

test('the exported changes work with git and can be applied to a newer package', async () => {
  const { page } = await opened(session);
  await find(page, 'G3', 'B/G3');
  await setField(page, 'Maximum speed (kt)', '8');
  await page.getByRole('tab', { name: 'Changes' }).click();
  const patch = await downloaded(page, 'Export just the changes');
  assert.match(patch.name, /^EDZZ-changes-\d{4}-\d\d-\d\d\.patch$/);
  assert.ok(patch.bytes.length < 500, `${patch.bytes.length} bytes`);
  writeFileSync(join(dir, 'x.patch'), patch.bytes);
  execFileSync('git', ['-c', 'core.autocrlf=false', 'apply', '--whitespace=nowarn', 'x.patch'], { cwd: dir, env: { ...process.env, GIT_CEILING_DIRECTORIES: tmpdir() } });
  assert.equal(textOf(readFileSync(join(dir, ESE))), ese.replace('TAXI:B/G3:10:', 'TAXI:B/G3:8:'));
  writeFileSync(join(dir, ESE), FILES[ESE]);
  await page.context().close();

  // The next package has another file name, and other lines around the change.
  const newer = ese.replace('TAXI:B/G2:', 'TAXI:B/G2X:').replace('[GROUND]\r\n', '[GROUND]\r\n; AIRAC 2613\r\n');
  const next = await opened(session, { 'EDZZ_2613.ese': latin1(newer), 'EDZZ_2613.sct': FILES[SCT] });
  await putFiles(next.page, { 'x.patch': patch.bytes });
  await pickNext(next.page, 'x.patch');
  await next.page.getByRole('tab', { name: 'Changes' }).click();
  await next.page.getByRole('button', { name: 'Apply exported changes' }).click();
  await next.page.getByText('1 of 1 changes applied').waitFor();
  await save(next.page);
  assert.equal(await now(next.page, 'EDZZ_2613.ese'), newer.replace('TAXI:B/G3:10:', 'TAXI:B/G3:8:'));
  await next.page.context().close();
});

test('each change in the list leads to its place on the map', async () => {
  const { page, errors } = await opened(session, ALL);
  const patch = patchFor(ESE, ese, [['EDZZ STAND:G1', 'EDZZ STAND:G1A'], ['TAXI:B/G2:10:', 'TAXI:B/G2:8:']])
    + patchFor(SCT, sct, [['OSTRA', 'OSTRB'], ['N055.12.06.177 E005.25.01.246', 'N055.12.06.177 E005.25.01.000'], ['zzBuilding N055', 'zzApron N055'], ['"Terminal"', '"Terminal 1"']])
    + patchFor(SCENARIO, textOf(ALL[SCENARIO]), [['START:4', 'START:5']]);
  await putFiles(page, { 'x.patch': latin1(patch) });
  await openSingle(page, 'x.patch');
  await page.getByText('7 of 7 changes applied').waitFor();
  const follow = async (i: number) => {
    await page.getByRole('tab', { name: 'Changes' }).click();
    await page.locator('.hunk button').nth(i).click();
  };
  for (const [i, name] of [[0, 'G1A'], [1, 'B/G2 (G2)'], [3, 'EDZZ Markings'], [4, 'EDZZ Buildings'], [5, 'Terminal 1']] as const) {
    await follow(i);
    await page.getByRole('tab', { name: 'Edit' }).click();
    await page.getByRole('heading', { name, exact: true }).waitFor();
  }
  await follow(2);
  await page.locator('.toast', { hasText: 'Line 36 of EDZZ.sct has no place on the map.' }).waitFor();
  await follow(6);
  await page.getByRole('heading', { name: 'MUS7', exact: true }).waitFor();
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('changes saved on an earlier day are exported by comparing with the original files', async () => {
  const edited = ese.replace('TAXI:B/G3:10:', 'TAXI:B/G3:8:').replace('TAXI:B/G6:10:', 'TAXI:B/G6:9:');
  const { page } = await opened(session, { ...FILES, [ESE]: latin1(edited) });
  await putFiles(page, { 'original/EDZZ_2612.ese': FILES[ESE], 'original/EDZZ_2612.sct': FILES[SCT] });
  await pickNext(page, 'original/EDZZ_2612.ese', 'original/EDZZ_2612.sct');
  await page.getByRole('tab', { name: 'Changes' }).click();
  const patch = await downloaded(page, 'Compare with original files');
  await page.getByText('Exported 2 places where your files differ').waitFor();
  const added = textOf(patch.bytes).split('\n').filter((l) => /^[-+]/.test(l));
  assert.deepEqual(added, [
    `--- a/${ESE}\t`,
    `+++ b/${ESE}\t`,
    '-TAXI:B/G3:10:1:G3\r',
    '+TAXI:B/G3:8:1:G3\r',
    '-TAXI:B/G6:10:1:G6\r',
    '+TAXI:B/G6:9:1:G6\r',
  ]);
  await page.context().close();
});

test('a file that can’t be read is named, and the others open', async () => {
  const { page } = await newPage(session);
  await page.evaluate(() => {
    const { getFile } = FileSystemFileHandle.prototype;
    FileSystemFileHandle.prototype.getFile = async function () {
      if (this.name.endsWith('.asr')) throw new DOMException('The requested file could not be read.', 'NotReadableError');
      return getFile.call(this);
    };
  });
  await openFolder(page, FILES);
  await exampleShown(page);
  await page.getByText(`Can’t be read: ${ASR}`).waitFor();
  await openSingle(page, ASR);
  await page.getByRole('alert').getByText(`Can’t be read: ${ASR}`).waitFor();
  await page.context().close();
});

test('of several cycles in a folder the newest opens, and unsaved changes aren’t dropped without asking', async () => {
  const { page } = await newPage(session);
  const old = latin1(ese.replace('TAXI:B/G1:10:', 'TAXI:B/G1:9:'));
  await openFolder(page, { 'Old/EDZZ.ese': old, 'Old/EDZZ.sct': FILES[SCT], 'New/EDZZ.ese': FILES[ESE], 'New/EDZZ.sct': FILES[SCT] });
  const speed = async () => {
    await find(page, 'G1', 'B/G1');
    return page.getByLabel('Maximum speed (kt)').inputValue();
  };
  const openOld = () => openMenu(page, 'Old/EDZZ.ese');
  assert.equal(await speed(), '10');
  await setField(page, 'Maximum speed (kt)', '12');
  await openOld();
  await page.getByRole('dialog').getByText('EDZZ.ese has unsaved changes').waitFor();
  await page.getByRole('button', { name: 'Keep it open' }).click();
  assert.equal(await page.getByLabel('Maximum speed (kt)').inputValue(), '12');

  const asked = page.waitForEvent('dialog');
  void page.close({ runBeforeUnload: true });
  const dialog = await asked;
  assert.equal(dialog.type(), 'beforeunload');
  await dialog.dismiss();

  await openOld();
  await page.getByRole('button', { name: 'Drop the changes' }).click();
  assert.equal(await speed(), '9');
  await page.context().close();
});

test('a file that changed on disk isn’t overwritten without asking', async () => {
  const { page } = await opened(session);
  await find(page, 'G1', 'B/G1');
  await setField(page, 'Maximum speed (kt)', '12');
  const other = latin1(`${ese}; added by someone else\r\n`);
  await putFiles(page, { [ESE]: other });
  await saveButton(page).click();
  await page.getByRole('heading', { name: 'EDZZ.ese was changed by another program' }).waitFor();
  await page.getByRole('button', { name: 'Cancel' }).click();
  assert.deepEqual(await readFile(page, ESE), other);
  await saveButton(page).click();
  await page.getByRole('button', { name: 'Replace it' }).click();
  await page.locator('.toast', { hasText: 'Saved' }).waitFor();
  assert.equal(await now(page, ESE), ese.replace('TAXI:B/G1:10:', 'TAXI:B/G1:12:'));
  await page.context().close();
});

test('permission is asked for all files at once, and a refused file doesn’t stop the others', async () => {
  const { page } = await opened(session);
  await find(page, 'G1', 'B/G1');
  await setField(page, 'Maximum speed (kt)', '12');
  await openScreen(page, ASR);
  await page.getByRole('button', { name: 'Geo lines, show the list' }).click();
  await page.getByLabel('EDZZ Holding').uncheck();
  await page.getByRole('button', { name: 'Store the layers in the screen' }).click();
  // Files in the browser's own file system need no permission, so this plays the part of the browser.
  await page.evaluate(() => {
    const asked: string[] = [];
    const handle = FileSystemFileHandle.prototype as unknown as Record<string, unknown>;
    handle.queryPermission = async () => 'prompt';
    handle.requestPermission = async function (this: FileSystemFileHandle) {
      asked.push(this.name);
      while (asked.length < 2) await new Promise((r) => setTimeout(r, 20));
      return this.name.endsWith('.ese') ? 'denied' : 'granted';
    };
  });
  await saveButton(page).click();
  await page.getByText('Saved EDZZ_GND.asr. EDZZ.ese wasn’t saved. The browser has no permission to change it.').waitFor();
  assert.deepEqual(await readFile(page, ESE), FILES[ESE]);
  assert.notDeepEqual(await readFile(page, ASR), FILES[ASR]);
  assert.ok(await saveButton(page).isEnabled(), 'the refused file can be saved later');
  await page.context().close();
});

test('a folder that Chrome protects, like AppData, can be opened read-only, and what changed in it is downloaded', async () => {
  const { page, errors } = await newPage(session);
  await page.goto(onDisk());
  await page.evaluate(() => {
    (DataTransferItem.prototype as unknown as Record<string, unknown>).getAsFileSystemHandle = async () => {
      throw new DOMException('The user aborted a request.', 'AbortError');
    };
  });
  await drop(page, join(dir, 'EDZZ'));
  await page.locator('.toast', { hasText: 'Open a copy in another folder, or open it read-only.' }).waitFor();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'open it read-only' }).click()]);
  const input = page.locator('head input');
  assert.equal(await input.count(), 1, 'the page holds it, or the browser may forget it');
  await chooser.setFiles(join(dir, 'EDZZ'));
  await exampleShown(page);
  assert.equal(await input.count(), 0);
  await page.locator('.toast', { hasText: 'To save in place, open a copy in another folder' }).waitFor();
  assert.equal(await page.locator('.picker-field.screens option').count(), 2);
  await find(page, 'G1', 'B/G1');
  await setField(page, 'Maximum speed (kt)', '12');
  await page.getByRole('tab', { name: 'Changes' }).click();
  // Twice, because the browser may have stopped the first download.
  for (const _ of [1, 2]) {
    const file = await downloaded(page, 'Download', page.locator('details', { hasText: 'EDZZ.ese' }));
    assert.equal(file.name, 'EDZZ.ese');
    assert.equal(textOf(file.bytes), ese.replace('TAXI:B/G1:10:', 'TAXI:B/G1:12:'));
  }
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('a file that Chrome refuses to change is downloaded instead', async () => {
  const { page } = await opened(session);
  await find(page, 'G1', 'B/G1');
  await setField(page, 'Maximum speed (kt)', '12');
  await page.evaluate(() => {
    FileSystemFileHandle.prototype.createWritable = async () => {
      throw new DOMException('An attempt was made to break through the security policy of the user agent.', 'SecurityError');
    };
  });
  const [download] = await Promise.all([page.waitForEvent('download'), saveButton(page).click()]);
  assert.equal(textOf(readFileSync(await download.path())), ese.replace('TAXI:B/G1:10:', 'TAXI:B/G1:12:'));
  await page.locator('.toast', { hasText: 'Downloaded EDZZ.ese. Put it in place of the old file. The browser protects this folder' }).waitFor();
  assert.deepEqual(await readFile(page, ESE), FILES[ESE]);
  await page.context().close();
});

test('in browsers without access to the files on disk, a dropped folder opens and changed files are downloaded', async () => {
  const { page } = await newPage(session);
  // Firefox and Safari don't have these.
  await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    w.showOpenFilePicker = w.showDirectoryPicker = undefined;
    delete (DataTransferItem.prototype as unknown as Record<string, unknown>).getAsFileSystemHandle;
  });
  await drop(page, join(dir, 'EDZZ'));
  await exampleShown(page);
  assert.equal(await page.locator('.picker-field.screens option').count(), 2);
  await find(page, 'G1', 'B/G1');
  await setField(page, 'Maximum speed (kt)', '12');
  const file = await downloaded(page, 'Download', page.getByRole('banner'));
  assert.equal(file.name, 'EDZZ.ese');
  assert.equal(textOf(file.bytes), ese.replace('TAXI:B/G1:10:', 'TAXI:B/G1:12:'));
  await page.context().close();
});

test('changes that can’t all be written are taken back, and nothing says they were applied', async () => {
  const { page } = await opened(session);
  const [first] = ese.split('\r\n');
  const patch = patchFor(ESE, ese, [[first, `${first} edited`]]) + patchFor(SCT, sct, [['"Terminal"', '"滑走路"']]);
  await putFiles(page, { 'x.patch': new TextEncoder().encode(patch) });
  await pickNext(page, 'x.patch');
  await page.getByRole('tab', { name: 'Changes' }).click();
  await page.getByRole('button', { name: 'Apply exported changes' }).click();
  await page.getByRole('alert').waitFor();
  assert.equal(await page.getByText('changes applied').count(), 0);
  assert.ok(await saveButton(page).isDisabled(), 'no file was changed');
  await page.context().close();
});

test('saving twice at once asks nothing', async () => {
  const { page } = await opened(session);
  await find(page, 'G1', 'B/G1');
  await setField(page, 'Maximum speed (kt)', '12');
  await page.evaluate(() => {
    const press = (repeat: boolean) => window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, repeat }));
    press(false);
    for (let i = 0; i < 5; i++) (press(false), press(true));
  });
  await page.locator('.toast', { hasText: 'Saved EDZZ.ese' }).waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.equal(await now(page, ESE), ese.replace('TAXI:B/G1:10:', 'TAXI:B/G1:12:'));
  await page.context().close();
});
