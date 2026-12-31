import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { chromium, type Browser, type FrameLocator, type Page } from 'playwright-core';
import { buildPage } from '../../scripts/build.ts';
import { between as partOfTheWay, type LatLon } from '../../src/core/geo/coords.ts';
import { parseCoord } from '../../src/core/geo/notation.ts';
import { View } from '../../src/ui/map/view.ts';
import { example, textOf } from '../helpers.ts';

/** Starts the built page in a real browser and hands it files the way the file pickers would. */

const CHROME = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'];

export interface Session {
  browser: Browser;
  url: string;
  close: () => Promise<void>;
}

export async function start(): Promise<Session> {
  const html = await buildPage();
  const server: Server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const executablePath = CHROME.find((p) => p && existsSync(p));
  if (!executablePath) throw new Error('No Chrome found. Set CHROME to its path.');
  const browser = await chromium.launch({ executablePath, args: process.getuid?.() === 0 ? ['--no-sandbox'] : [] });
  return {
    browser,
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    close: async () => {
      await browser.close();
      server.close();
    },
  };
}

export interface Opened {
  page: Page;
  /** Everything the page logged as an error, and every request it tried to make. */
  errors: string[];
  requests: string[];
}

export async function newPage(session: Session, { width = 1440, height = 860, scale = 1 } = {}): Promise<Opened> {
  const context = await session.browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, acceptDownloads: true });
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(session.url);
  page.on('request', (r) => !r.url().startsWith('blob:') && requests.push(r.url()));
  return { page, errors, requests };
}

/** Puts files into the browser's private file system. They have real handles there, like files on disk. */
export async function putFiles(page: Page, files: Record<string, Uint8Array>): Promise<void> {
  for (const [path, bytes] of Object.entries(files)) {
    await page.evaluate(
      async ([path, base64]) => {
        const parts = path.split('/');
        let dir = await navigator.storage.getDirectory();
        for (const name of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(name, { create: true });
        const file = await dir.getFileHandle(parts[parts.length - 1], { create: true });
        const stream = await file.createWritable();
        await stream.write(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
        await stream.close();
      },
      [path, Buffer.from(bytes).toString('base64')] as const,
    );
  }
}

export async function readFile(page: Page, path: string): Promise<Uint8Array> {
  const base64 = await page.evaluate(async (path) => {
    const parts = path.split('/');
    let dir = await navigator.storage.getDirectory();
    for (const name of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(name);
    const file = await (await dir.getFileHandle(parts[parts.length - 1])).getFile();
    const bytes = new Uint8Array(await file.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
  }, path);
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

/** Answers the next file picker with files from the browser's private file system. */
export const pickNext = (page: Page, ...paths: string[]) =>
  page.evaluate((paths) => {
    const resolve = async (path: string) => {
      const parts = path.split('/');
      let folder = await navigator.storage.getDirectory();
      for (const name of parts.slice(0, -1)) folder = await folder.getDirectoryHandle(name);
      return folder.getFileHandle(parts[parts.length - 1]);
    };
    (window as unknown as { showOpenFilePicker: () => Promise<unknown> }).showOpenFilePicker = () => Promise.all(paths.map(resolve));
  }, paths);

/** Chooses something from the Open menu. */
export async function openMenu(page: Page, item: string): Promise<void> {
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await page.getByRole('button', { name: item }).click();
}

/** Opens single files that `putFiles` has put into the private file system. */
export async function openSingle(page: Page, ...paths: string[]): Promise<void> {
  await pickNext(page, ...paths);
  const first = page.getByRole('button', { name: 'Open single files' });
  if (await first.isVisible()) await first.click();
  else await openMenu(page, 'Single files…');
}

/** Clicks "Open a package folder" and answers the folder picker with the private file system. */
export async function openFolder(page: Page, files: Record<string, Uint8Array>): Promise<void> {
  await putFiles(page, files);
  await page.evaluate(() => {
    (window as unknown as { showDirectoryPicker: () => Promise<unknown> }).showDirectoryPicker = () => navigator.storage.getDirectory();
  });
  const first = page.getByRole('button', { name: 'Open a package folder' });
  if (await first.isVisible()) await first.click();
  else await openMenu(page, 'Package folder…');
  await page.locator('.window.left').waitFor();
}

export const ESE = 'EDZZ/EDZZ.ese';
export const SCT = 'EDZZ/EDZZ.sct';
export const ASR = 'EDZZ/ASR/EDZZ_GND.asr';
export const FILES: Record<string, Uint8Array> = { [ESE]: example('EDZZ.ese'), [SCT]: example('EDZZ.sct'), [ASR]: example('EDZZ_GND.asr') };
export const ese = textOf(FILES[ESE]);
export const sct = textOf(FILES[SCT]);

export async function opened(session: Session, files: Record<string, Uint8Array> = FILES): Promise<Opened> {
  const p = await newPage(session);
  await openFolder(p.page, files);
  await settle(p.page);
  return p;
}

/** Drops files or folders from the disk on the page. */
export async function drop(page: Page, ...paths: string[]): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const data = { items: [], files: paths, dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await cdp.send('Input.dispatchDragEvent', { type, x: 400, y: 300, data });
}

/** A new folder on the disk with the built page as `editor.html` and the example airport. */
export async function folderOnDisk(): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'editor-'));
  for (const [path, bytes] of [...Object.entries(FILES), ['editor.html', await buildPage()] as const]) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), bytes);
  }
  return dir;
}

/** Waits until the map has drawn what changed. */
export const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))));

/** What the map shows: the place in its middle, the scale and the rotation. */
export const viewOf = async (page: Page) => (await page.locator('.map').getAttribute('data-view'))!.split(' ').map(Number);
export const picture = (page: Page) => page.locator('.map').screenshot();

/** The pixel of a coordinate, worked out from the view the map was drawn with. */
export async function pixel(page: Page, at: LatLon): Promise<[number, number]> {
  await settle(page);
  const box = (await page.locator('.map').boundingBox())!;
  const view = new View();
  [view.x, view.y, view.scale, view.rotation] = await viewOf(page);
  view.width = box.width;
  view.height = box.height;
  const [x, y] = view.toScreen(at);
  return [box.x + x, box.y + y];
}

export const at = (lat: string, lon: string): LatLon => ({ lat: parseCoord(lat, 'lat')!, lon: parseCoord(lon, 'lon')! });
export const between = (a: LatLon, b: LatLon, part = 0.5): LatLon => partOfTheWay(a, b, part);

export async function click(page: Page, place: LatLon): Promise<void> {
  await page.mouse.click(...(await pixel(page, place)));
  await settle(page);
}

/** Drags from one place to another, or by a number of pixels. */
export async function drag(page: Page, from: LatLon, to: LatLon | [number, number], key?: string): Promise<void> {
  const [x0, y0] = await pixel(page, from);
  const [x1, y1] = Array.isArray(to) ? [x0 + to[0], y0 + to[1]] : await pixel(page, to);
  await page.mouse.move(x0, y0);
  if (key) await page.keyboard.down(key);
  await page.mouse.down();
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 3 });
  await page.mouse.move(x1, y1, { steps: 3 });
  await page.mouse.up();
  if (key) await page.keyboard.up(key);
  await settle(page);
}

/** Coordinates of a piece, found by the start of its header line. */
export function coordsOf(text: string, header: string, nth = 0): LatLon[] {
  const lines = text.split(/\r?\n/);
  let i = -1;
  for (let n = 0; n <= nth; n++) i = lines.findIndex((l, k) => k > i && l.startsWith(header));
  const found: LatLon[] = [];
  for (let k = i + 1; lines[k]?.startsWith('COORD:'); k++) found.push(at(lines[k].split(':')[1], lines[k].split(':')[2]));
  return found;
}

/** How often a place occurs as a coordinate of the network. */
export const countAt = (text: string, p: LatLon): number =>
  text.split('\r\n').filter((l) => l.startsWith('COORD:') && at(l.split(':')[1], l.split(':')[2]).lat === p.lat).length;

export async function setField(page: Page, label: string, value: string): Promise<void> {
  const field = page.getByLabel(label, { exact: true });
  await field.fill(value);
  await field.press('Enter');
}

/** Selects a piece through the search field. */
export async function find(page: Page, text: string, name: string): Promise<void> {
  await page.getByLabel('Find', { exact: true }).fill(text);
  await page.locator('.list button', { hasText: name }).first().click();
  await settle(page);
}

/** Waits until the example airport is open. The text is for screen readers and says what the colours count. */
export const exampleShown = (page: Page | FrameLocator) => page.getByText('19 taxiway pieces, 13 named ends, 6 runway exits, 1 piece for vehicles').waitFor();

export const screenOf = (page: Page) => page.locator('.picker-field.screens select').inputValue();

export async function openScreen(page: Page, path: string): Promise<void> {
  await page.locator('.picker-field.screens select').selectOption(path);
  await settle(page);
}

export const saveButton = (page: Page) => page.getByRole('banner').getByRole('button', { name: 'Save', exact: true });

export async function save(page: Page): Promise<void> {
  await saveButton(page).click();
  // The message may still be the one of the time before.
  await page.getByRole('banner').locator('[aria-label="Save"][aria-disabled]').waitFor();
  await page.locator('.toast', { hasText: 'Saved' }).waitFor();
}

export const now = async (page: Page, path: string): Promise<string> => textOf(await readFile(page, path));
