import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { nearestOnSegment, type LatLon } from '../../src/core/geo/coords.ts';
import { formatPosition } from '../../src/core/geo/notation.ts';
import { addedLines, changedLines, latin1 } from '../helpers.ts';
import { at, between, click, coordsOf, countAt, drag, ESE, ese, FILES, find, now, opened, pixel, readFile, save, SCT, sct, type Session, setField, settle, start, viewOf } from './browser.ts';

/** The ground network: moved, drawn and changed, judged by the bytes that end up on disk. */

let session: Session;
before(async () => {
  session = await start();
});
after(() => session.close());

/** A piece as the example has it. */
const pieceText = (header: string, pts: readonly LatLon[]): string => [header, ...pts.map((p) => `COORD:${formatPosition(p).replace(' ', ':')}`), '', ''].join('\r\n');

test('dragging a junction moves every piece on it and saves only those lines', async () => {
  const { page, errors, requests } = await opened(session);
  const a3 = coordsOf(ese, 'TAXI:A3:');
  // Three pieces and no exit meet where A3 leaves A.
  await click(page, between(a3[0], a3[1], 0.7));
  await page.getByRole('heading', { name: 'A3 (A3)' }).waitFor();
  await drag(page, a3[0], [12, 9]);
  await save(page);
  const changes = changedLines(ese, await now(page, ESE));
  assert.equal(changes.length, 6, changes.join('\n'));
  const added = changes.filter((c) => c.startsWith('+'));
  assert.equal(new Set(added).size, 1, 'all three lines have the same new coordinate');
  assert.match(added[0], /^\+COORD:N055\.1\d\.\d\d\.\d{3}:E005\.2\d\.\d\d\.\d{3}\r$/);
  assert.deepEqual(await readFile(page, SCT), FILES[SCT], 'the .sct file is untouched');

  await page.getByRole('button', { name: 'Undo' }).click();
  await save(page);
  assert.deepEqual(await readFile(page, ESE), FILES[ESE], 'undo and save give the original bytes');
  assert.deepEqual([errors, requests], [[], []]);
  await page.context().close();
});

test('Alt takes one piece off its junction, and dropping it on a line splits that line', async () => {
  const { page } = await opened(session);
  const g4 = coordsOf(ese, 'TAXI:B/G4:');
  const b = coordsOf(ese, 'TAXI:B:15:1', 4);
  await click(page, between(g4[0], g4[1]));
  await page.getByRole('heading', { name: 'B/G4 (G4)' }).waitFor();
  await drag(page, g4[0], between(b[0], b[1], 0.4), 'Alt');
  await save(page);
  const text = await now(page, ESE);
  const pieces = (t: string) => t.split('\r\n').filter((l) => l.startsWith('TAXI:B:15:1')).length;
  assert.equal(pieces(text), pieces(ese) + 1, 'B has one piece more');
  assert.equal(countAt(text, coordsOf(text, 'TAXI:B/G4:')[0]), 3, 'the end of G4 and both halves of B share one coordinate');
  await page.context().close();
});

test('a double click adds a point on the line, even with an area underneath', async () => {
  const { page } = await opened(session);
  const g4 = coordsOf(ese, 'TAXI:B/G4:');
  await find(page, 'G4', 'B/G4');
  await page.mouse.dblclick(...(await pixel(page, between(g4[0], g4[1], 0.3))));
  await settle(page);
  await page.getByRole('heading', { name: 'B/G4 (G4)' }).waitFor();
  await save(page);
  const text = await now(page, ESE);
  assert.equal(addedLines(ese, text).length, 1);
  const pts = coordsOf(text, 'TAXI:B/G4:');
  assert.equal(pts.length, g4.length + 1);
  assert.ok(nearestOnSegment(pts[1], g4[0], g4[1]).metres < 0.05, 'the new point lies on the line');
  await page.context().close();
});

test('clicking again on the same spot selects what lies underneath', async () => {
  const { page } = await opened(session);
  const g4 = coordsOf(ese, 'TAXI:B/G4:');
  await find(page, 'G4', 'B/G4');
  const place = between(g4[0], g4[1], 0.3);
  await click(page, place);
  await page.getByRole('heading', { name: 'B/G4 (G4)' }).waitFor();
  const clickAgain = async (next: string) => {
    await page.waitForTimeout(500);
    await click(page, place);
    await page.getByRole('heading', { name: next }).waitFor();
  };
  // The painted line lies exactly under the piece, then come the apron and the grass, and it starts over.
  for (const next of ['EDZZ Markings', 'EDZZ Apron', 'EDZZ Grass', 'B/G4 (G4)', 'EDZZ Markings']) await clickAgain(next);
  await page.keyboard.press('Escape');
  await clickAgain('B/G4 (G4)');
  await page.context().close();
});

test('properties are changed in the form and refused if they break the format', async () => {
  const { page } = await opened(session);
  await find(page, 'G1', 'B/G1');
  await setField(page, 'End point name', '42');
  await page.getByRole('alert').getByText('starts with a letter').waitFor();
  assert.equal(await page.getByLabel('End point name').inputValue(), 'G1');
  await setField(page, 'End point name', 'G1A');
  await setField(page, 'Maximum speed (kt)', '12');
  await page.getByRole('radio', { name: 'Aircraft and vehicles' }).check();
  await save(page);
  assert.deepEqual(changedLines(ese, await now(page, ESE)), ['-TAXI:B/G1:10:1:G1 ; S\xfcdseite\r', '+TAXI:B/G1:12:3:G1A ; S\xfcdseite\r']);
  await page.context().close();
});

test('exits keep the order of the file and move only on request', async () => {
  const { page } = await opened(session);
  await page.getByRole('tab', { name: 'Exits' }).click();
  const order = () => page.locator('.exits strong').allTextContents();
  assert.deepEqual(await order(), ['A4', 'A3', 'A5']);
  await page.getByRole('button', { name: 'Move 08 A3 up' }).click();
  assert.deepEqual(await order(), ['A3', 'A4', 'A5']);
  await save(page);
  const block = (name: string) => new RegExp(`EXIT:08:${name}:[^]*?\r\n\r\n`).exec(ese)![0];
  assert.equal(await now(page, ESE), ese.replace(block('A4') + block('A3'), block('A3') + block('A4')));
  await page.context().close();
});

test('drawing a piece joins it to the network and names it', async () => {
  const { page } = await opened(session);
  const b = coordsOf(ese, 'TAXI:B:15:1', 2);
  const g = coordsOf(ese, 'TAXI:B/G2:');
  await page.keyboard.press('t');
  await click(page, between(b[0], b[1], 0.5));
  const [x, y] = await pixel(page, g[1]);
  await page.mouse.click(x - 14, y);
  await page.keyboard.press('Enter');
  await page.getByLabel('Name', { exact: true }).waitFor();
  // The new piece takes the name of what it starts on, ready to be typed over.
  await page.keyboard.type('B/G9');
  await page.keyboard.press('Enter');
  await setField(page, 'End point name', 'G9');
  await save(page);
  const text = await now(page, ESE);
  // Speed and usage flag are the ones of B, where it starts.
  assert.equal(countAt(text, coordsOf(text, 'TAXI:B/G9:15:1:G9')[0]), 3);
  addedLines(ese, text);
  await page.context().close();
});

test('a new exit begins on the centreline and knows its runway and side', async () => {
  const { page } = await opened(session);
  const a = coordsOf(ese, 'TAXI:A:20:1', 1);
  const line = sct.split('\r\n').find((l) => /^08\s+26\s/.test(l))!;
  const ends = line.match(/[NE]\d{3}(?:\.\d+)+/g)!;
  const [from, to] = [at(ends[0], ends[1]), at(ends[2], ends[3])];
  const goal = between(a[0], a[1], 0.5);
  const begin = nearestOnSegment(goal, from, to).at;
  await page.keyboard.press('e');
  // Clicked beside the line, it snaps to it.
  const [x, y] = await pixel(page, begin);
  await page.mouse.click(x, y + 5);
  await click(page, goal);
  await page.locator('.heading', { hasText: 'Runway exit' }).waitFor();
  assert.ok(await page.getByRole('radio', { name: 'Right' }).isChecked());
  await setField(page, 'Exit name', 'A9');
  await save(page);
  const text = await now(page, ESE);
  const pts = coordsOf(text, 'EXIT:08:A9:RIGHT:15');
  assert.equal(pts.length, 2);
  assert.ok(nearestOnSegment(pts[0], from, to).metres < 0.05, 'it starts on the centreline');
  assert.equal(countAt(text, pts[1]), 3, 'A was split where the exit meets it');
  const exits = [...text.matchAll(/^EXIT:08:(\w+)/gm)].map((m) => m[1]);
  assert.deepEqual(exits, ['A4', 'A3', 'A5', 'A9'], 'it goes last in the order of its runway');
  await page.context().close();
});

test('the map can be moved and zoomed from the keyboard', async () => {
  const { page } = await opened(session);
  await page.locator('.map').focus();
  const [x, , scale] = await viewOf(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('+');
  await settle(page);
  const [x2, , scale2] = await viewOf(page);
  assert.ok(x2 > x && scale2 > scale);
  await page.keyboard.press('f');
  await settle(page);
  assert.ok(Math.abs((await viewOf(page))[2] - scale) < 1e-6);
  await page.context().close();
});

test('odd values can be seen and repaired, and new pieces don’t take them over', async () => {
  const odd = ese.replace('EXIT:08:A4:RIGHT:50', 'EXIT:08:A4:links:50').replaceAll('TAXI:B:15:1', 'TAXI:B:15kt:0');
  const { page, errors } = await opened(session, { ...FILES, [ESE]: latin1(odd) });
  await page.getByRole('tab', { name: 'Exits' }).click();
  await page.locator('.exits .exit', { hasText: 'A4' }).click();
  await page.getByRole('tab', { name: 'Edit' }).click();
  assert.ok(await page.getByRole('radio', { name: 'links' }).isChecked());
  await page.getByRole('radio', { name: 'Right' }).check();
  await save(page);
  assert.equal(await now(page, ESE), odd.replace(':links:', ':RIGHT:'));

  const b = coordsOf(odd, 'TAXI:B:15kt:0', 2);
  await page.keyboard.press('Escape');
  await page.keyboard.press('f');
  await page.keyboard.press('t');
  await click(page, between(b[0], b[1], 0.5));
  const [x, y] = await pixel(page, between(b[0], b[1], 0.5));
  await page.mouse.click(x - 60, y + 50);
  await page.keyboard.press('Enter');
  await save(page);
  assert.match(await now(page, ESE), /\r\nTAXI:B:15:1\r\n/);
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('several pieces get the same values, two of them become one, and Delete takes them all', async () => {
  const { page } = await opened(session);
  const [g2, g3, g4] = ['G2', 'G3', 'G4'].map((name) => coordsOf(ese, `TAXI:B/${name}:`)[0]);
  await click(page, between(g2, g3));
  await page.keyboard.down('Shift');
  await click(page, between(g3, g4));
  await page.keyboard.up('Shift');
  await page.getByRole('heading', { name: '2 pieces' }).waitFor();
  await setField(page, 'Maximum speed (kt)', '12');
  await page.getByRole('button', { name: 'Join into one' }).click();
  await save(page);
  const [half, whole] = [(a: LatLon, b: LatLon) => pieceText('TAXI:B:15:1', [a, b]), pieceText('TAXI:B:12:1', [g2, g3, g4])];
  assert.equal(await now(page, ESE), ese.replace(half(g2, g3) + half(g3, g4), whole));
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();

  // A frame around everything: 33 taxiways and 6 exits.
  const { x, y, width, height } = (await page.locator('.map').boundingBox())!;
  await page.keyboard.down('Shift');
  await page.mouse.move(x + 5, y + 5);
  await page.mouse.down();
  await page.mouse.move(x + width - 5, y + height - 60, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await page.getByRole('heading', { name: '39 pieces' }).waitFor();
  await page.getByText('fields change the 33 taxiways only').waitFor();
  await page.keyboard.press('Delete');
  await save(page);
  assert.doesNotMatch(await now(page, ESE), /^(TAXI|EXIT|COORD):/m);
  await page.getByRole('button', { name: 'Undo' }).click();
  await save(page);
  assert.deepEqual(await readFile(page, ESE), FILES[ESE]);
  await page.context().close();
});

test('a marked point splits its piece or is deleted, and after that Delete takes the piece', async () => {
  const { page } = await opened(session);
  const pts = coordsOf(ese, 'TAXI:A4:');
  const whole = pieceText('TAXI:A4:30:1:A4', pts);
  await find(page, 'A4', 'A4');
  await click(page, pts[1]);
  await page.getByRole('button', { name: 'Split at the marked point' }).click();
  await save(page);
  const halves = pieceText('TAXI:A4:30:1', pts.slice(0, 2)) + pieceText('TAXI:A4:30:1:A4', pts.slice(1));
  assert.equal(await now(page, ESE), ese.replace(whole, halves), 'the name goes with the end that it is for');
  await page.getByRole('button', { name: 'Undo' }).click();

  await click(page, pts[1]);
  await page.keyboard.press('Delete');
  await save(page);
  assert.equal(await now(page, ESE), ese.replace(whole, pieceText('TAXI:A4:30:1:A4', [pts[0], pts[2]])));
  await page.keyboard.press('Delete');
  await save(page);
  assert.equal(await now(page, ESE), ese.replace(whole, ''));
  await page.context().close();
});
