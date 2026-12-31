import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import type { LatLon } from '../../src/core/geo/coords.ts';
import { sampleAt } from '../../src/core/simulation/track.ts';
import { latin1 } from '../helpers.ts';
import { changedExample, played, type Changes } from '../playing.ts';
import { click, drag, ESE, ese, openFolder, pixel, setField, settle, start, type Session } from './browser.ts';
import { ALL, openTraffic, picker, plane, row, saved, SCENARIO, taxis } from './traffic.ts';

/** Playing a scenario: the clock, what the map shows by then, and the list of who lands and takes off. */

let session: Session;
before(async () => {
  session = await start();
});
after(() => session.close());

const bar = (page: Page) => page.locator('.time-bar');
const time = (page: Page) => bar(page).locator('output').textContent();
const button = (page: Page, name: string) => bar(page).getByRole('button', { name, exact: true });
const goTo = async (page: Page, seconds: number) => {
  await page.getByLabel('Moment').fill(String(Math.floor(seconds)));
  await settle(page);
};
const seconds = (clock: string | null) => clock!.split(':').reduce((sum, n) => sum * 60 + Number(n), 0);
const tab = (page: Page, name: string) => page.getByRole('tab', { name }).click();
/** A row of the lists in the window on the right, by callsign. */
const entry = (page: Page, callsign: string) => page.locator('.window.right .list button', { has: page.getByText(callsign, { exact: true }) });
const cells = async (page: Page, callsign: string) => (await entry(page, callsign).locator('span').allTextContents()).map((t) => t.trim());
const open = (changes: Changes) => openTraffic(session, { ...ALL, [SCENARIO]: latin1(changedExample(changes)) });

/** One minute behind the one ahead on the same way, with the same type. */
const CLOSE: Changes = [['START:6', 'START:1'], ['$FPXMP20K:*A:I:AT76', '$FPXMP20K:*A:I:A321']];

test('a scenario plays on the map until it is stopped, and playing it changes nothing', async () => {
  const page = await openTraffic(session);
  assert.equal(await time(page), '0:00');
  await page.locator('.map').focus();
  await page.keyboard.press('p');
  await button(page, 'Stop').waitFor();
  await page.waitForFunction(() => document.querySelector('.time-bar output')!.textContent! > '0:03');
  await page.keyboard.press('p');
  await button(page, 'Play the scenario').waitFor();
  const stopped = await time(page);
  await page.waitForTimeout(120);
  assert.equal(await time(page), stopped);

  // By minute 4, MUS88 is on its way and MUS12A has left. A click finds them where they are.
  await goTo(page, 240);
  assert.equal(await time(page), '4:00');
  const { track } = played();
  for (const callsign of ['MUS88', 'MUS12A']) {
    await click(page, sampleAt(track(callsign)!, 240)!);
    await page.getByRole('heading', { name: callsign, exact: true }).waitFor();
  }
  // Esc lets go of the aircraft first, and then ends it.
  await page.locator('.map').focus();
  await page.keyboard.press('Escape');
  await page.getByRole('heading', { name: 'EDZZ_TWR_26' }).waitFor();
  assert.equal(await time(page), '4:00');
  await page.keyboard.press('Escape');
  await button(page, 'Back to editing').waitFor({ state: 'detached' });
  assert.equal(await time(page), '0:00');
  await click(page, plane('MUS12A'));
  await page.getByRole('heading', { name: 'MUS12A', exact: true }).waitFor();
  assert.equal(await page.locator('[aria-label="Save"][aria-disabled]').count(), 1);
  await page.context().close();
});

test('it stops at the end and begins again from the start', async () => {
  const page = await openTraffic(session);
  const end = seconds(await bar(page).locator('> span').textContent());
  await page.locator('.time-bar .choices').getByText('×60').click();
  await goTo(page, end - 20);
  await button(page, 'Play the scenario').click();
  await page.waitForFunction((end) => document.querySelector('.time-bar output')!.textContent === end, await bar(page).locator('> span').textContent());
  await button(page, 'Play the scenario').click();
  await page.waitForFunction(() => /^[01]:/.test(document.querySelector('.time-bar output')!.textContent!));
  // The keyboard moves the slider second by second, and P still works there.
  await page.getByLabel('Moment').focus();
  await page.keyboard.press('p');
  await button(page, 'Play the scenario').waitFor();
  await page.keyboard.press('Home');
  assert.equal(await time(page), '0:00');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  assert.equal(await time(page), '0:03');
  // The ground has no clock, and the scenario begins without one afterwards.
  await picker(page).selectOption('');
  await bar(page).waitFor({ state: 'detached' });
  await picker(page).selectOption(SCENARIO);
  assert.equal(await time(page), '0:00');
  await page.context().close();
});

test('while it plays nothing can be moved, and adding traffic ends it', async () => {
  const page = await openTraffic(session);
  // This also brings the arrivals into view.
  for (const name of ['Play the scenario', 'Stop']) await button(page, name).click();
  await goTo(page, 240);
  const { track } = played();
  await drag(page, sampleAt(track('MUS88')!, 240)!, [30, 30]);
  assert.equal(await page.locator('[aria-label="Save"][aria-disabled]').count(), 1, 'nothing changed');
  assert.equal(await time(page), '4:00');
  // Its form can still be changed, and shows at once what comes of it.
  await entry(page, 'MUS31').click();
  const lands = async () => seconds((await cells(page, 'MUS31'))[0]);
  const before = await lands();
  await setField(page, 'Start minute', '11');
  await settle(page);
  assert.equal(await lands(), before + 120);
  assert.equal(await time(page), '4:00');
  // If there is less to play than before, the clock isn't beyond the end.
  const end = () => bar(page).locator('> span').textContent();
  const later = seconds(await end());
  await goTo(page, later);
  await setField(page, 'Start minute', '9');
  await settle(page);
  assert.equal(seconds(await end()), later - 120);
  assert.equal(await time(page), await end());
  await page.locator('.map').focus();
  await page.keyboard.press('d');
  await page.getByRole('heading', { name: 'New departure' }).waitFor();
  assert.equal(await time(page), '0:00');
  // The other way round, going to another moment puts the tool away.
  await goTo(page, 240);
  await page.getByRole('heading', { name: 'New departure' }).waitFor({ state: 'detached' });
  await click(page, taxis[0].pts[0]);
  await page.locator('.map').focus();
  await page.keyboard.press('Escape');
  await page.getByText('EDZZ · 7 aircraft').waitFor();
  await page.context().close();
});

test('the sequence shows who comes too close, and a click shows both of them at that moment', async () => {
  const page = await open(CLOSE);
  assert.equal(await page.getByRole('tab', { name: 'Sequence' }).textContent(), 'Sequence1');
  await tab(page, 'Sequence');
  await page.getByText('Landing on 26').waitFor();
  const { landings } = played(CLOSE);
  const [first, second] = landings;
  const clock = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
  assert.deepEqual((await cells(page, 'MUS88')).slice(0, 3), [clock(first.at), 'MUS88', 'A321 M']);
  const [least, most] = second.gap!.range();
  assert.deepEqual(await cells(page, 'XMP20K'), [clock(second.at), 'XMP20K', 'A321 M', `${second.gap!.miles!.toFixed(1)} < 3`, `${least!.toFixed(1)}–${most!.toFixed(1)}`]);

  await entry(page, 'XMP20K').click();
  await settle(page);
  assert.equal(await time(page), clock(first.at));
  const box = (await page.locator('.map').boundingBox())!;
  const places: LatLon[] = [sampleAt(played(CLOSE).track('MUS88')!, first.at)!, sampleAt(played(CLOSE).track('XMP20K')!, first.at)!];
  for (const place of places) {
    const [x, y] = await pixel(page, place);
    assert.ok(x > box.x && y > box.y && x < box.x + box.width && y < box.y + box.height, `${x} ${y}`);
  }
  // From far away it comes closer, so that the miles have room between them.
  await page.locator('.map').focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('-');
  await entry(page, 'XMP20K').click();
  await settle(page);
  const [[x0, y0], [x1, y1]] = [await pixel(page, places[0]), await pixel(page, places[1])];
  assert.ok(Math.hypot(x0 - x1, y0 - y1) > 100, `${Math.hypot(x0 - x1, y0 - y1)} pixels`);
  await tab(page, 'Traffic');
  await page.getByRole('heading', { name: 'XMP20K', exact: true }).waitFor();
  // In its form are the two next to it.
  assert.deepEqual(await page.locator('.list.landings .arrival').allTextContents(), ['MUS88', 'XMP20K', 'MUS31']);

  await tab(page, 'Sequence');
  await setField(page, 'Radar minimum', '2');
  await settle(page);
  assert.equal((await cells(page, 'XMP20K'))[3], second.gap!.miles!.toFixed(1));
  assert.equal(await page.getByRole('tab', { name: 'Sequence' }).textContent(), 'Sequence');
  await setField(page, 'Radar minimum', 'x');
  await page.getByRole('alert').getByText('Give a number from 0 to 100.').waitFor();
  await page.context().close();
});

test('behind a heavy one it takes more, by the categories one chooses', async () => {
  const page = await open([...CLOSE, ['$FPMUS88:*A:I:A321', '$FPMUS88:*A:I:B744']]);
  await tab(page, 'Sequence');
  const [, { gap }] = played([...CLOSE, ['$FPMUS88:*A:I:A321', '$FPMUS88:*A:I:B744']]).landings;
  assert.ok(gap!.miles! > 4 && gap!.miles! < 5, `${gap!.miles}`);
  const miles = gap!.miles!.toFixed(1);
  const seen = async () => [(await cells(page, 'MUS88'))[2], (await cells(page, 'XMP20K'))[3]];
  assert.deepEqual(await seen(), ['B744 H', `${miles} < 5`]);
  await page.getByText('RECAT-EU', { exact: true }).click();
  await settle(page);
  // There, 4 miles are enough.
  assert.deepEqual(await seen(), ['B744 B', miles]);
  await page.context().close();
});

test('when nothing is left to play, the scenario can be edited again', async () => {
  const page = await openTraffic(session);
  await goTo(page, 240);
  await button(page, 'Back to editing').waitFor();
  for (const callsign of ['MUS12A', 'MUS7', 'XMP415', 'MUS88', 'XMP20K', 'MUS31']) {
    await row(page, callsign).click();
    await page.keyboard.press('Delete');
  }
  await bar(page).getByText('Nothing moves here').waitFor();
  await page.keyboard.press('Control+z');
  await page.getByLabel('Moment').waitFor();
  assert.equal(await time(page), '0:00');
  assert.equal(await button(page, 'Back to editing').count(), 0);
  await page.context().close();
});

test('each departure has the SID that it is going to fly, with a warning if it is a wrong one', async () => {
  const page = await open([['$ROUTE:ZZ261 ZZ264 OSTRA MITTA', '$ROUTE:ZZ264 OSTRA MITTA'], [':WESTA Z20 HAFEN', ':OSTRA Z10 FERNA'], ['$FPMUS7:*A:I', '$FPMUS7:*A:V']]);
  await tab(page, 'Sequence');
  assert.deepEqual(await cells(page, 'MUS7'), ['4:00', 'MUS7', 'B738', '26', 'OSTRA1W']);
  const warnings = async (callsign: string) => page.locator('.leaving li', { has: page.getByText(callsign, { exact: true }) }).locator('p').allTextContents();
  assert.deepEqual(await warnings('MUS7'), []);
  assert.deepEqual(await warnings('MUS12A'), ['No SID begins with ZZ264 OSTRA']);
  assert.deepEqual(await warnings('XMP415'), ['WESTA1W ends at WESTA, the flight plan begins with OSTRA']);
  // The click shows it at its take-off, with all of its SID.
  await entry(page, 'XMP415').click();
  await settle(page);
  assert.equal(await time(page), '2:00');
  const box = (await page.locator('.map').boundingBox())!;
  const { track } = played();
  const samples = track('XMP415')!.samples;
  const [x, y] = await pixel(page, samples[samples.length - 1]);
  assert.ok(x < box.x || y < box.y || x > box.x + box.width || y > box.y + box.height, 'not all that comes after it');
  await setField(page, 'Time between two take-offs', '3');
  await settle(page);
  assert.equal((await cells(page, 'XMP415'))[0], '3:00');
  // The same things are among the checks.
  await tab(page, 'Checks');
  for (const title of ['Departure without a SID', 'SID leads elsewhere']) await page.getByText(title).waitFor();
  await page.context().close();
});

test('a SID without a runway in the .ese leaves from the one in use', async () => {
  const page = await openTraffic(session, { ...ALL, [ESE]: latin1(ese.replace('SID:EDZZ:26:OSTRA1W', 'SID:EDZZ::OSTRA1W')) });
  await tab(page, 'Sequence');
  assert.deepEqual((await cells(page, 'MUS7')).slice(3), ['26', 'OSTRA1W']);
  await page.context().close();
});

test('visual traffic stays at its stand, and a scenario without traffic has nothing to play', async () => {
  const page = await open([['$FPMUS12A:*A:I', '$FPMUS12A:*A:V'], ['$ROUTE:ZZ261 ZZ264 OSTRA MITTA FERNA\r\n', '']]);
  await tab(page, 'Sequence');
  await page.getByText('Staying at their stands').click();
  assert.deepEqual(await cells(page, 'MUS12A'), ['', 'MUS12A', 'A320', 'Visual rules, no SID']);
  await tab(page, 'Traffic');
  await page.getByRole('button', { name: 'New scenario' }).click();
  await bar(page).getByText('Nothing moves here').waitFor();
  await page.locator('.map').focus();
  await page.keyboard.press('p');
  await page.getByRole('alert').getByText('Nothing moves here.').waitFor();
  await tab(page, 'Sequence');
  await page.locator('.window.right').getByText('Nothing moves here').waitFor();
  await page.context().close();
});

test('the speeds are those of the package, and the profile chooses between several tables', async () => {
  const table = (knots: number) => latin1(['PERFAC:A321', `PERFLINE:30:${knots}:${knots}:${knots}:0:0:0:3000:1500`, 'PERFAC:B738', 'PERFLINE:30:250:250:220:0:0:0:3000:1500'].join('\r\n'));
  const files = {
    ...ALL,
    'EDZZ/Sim/AircraftPerformance.txt': table(230),
    'EDZZ/Slow/AircraftPerformance.txt': table(140),
    // Useless, but the others count all the same.
    'EDZZ/Odd/AircraftPerformance.txt': latin1('PERFAC\r\nPERFLINE'),
    'EDZZ/Slow.prf': latin1('Settings\tperformance\t\\EDZZ\\Slow\\AircraftPerformance.txt\r\n'),
    'EDZZ/Fast.prf': latin1('Settings\tperformance\t\\EDZZ\\Sim\\AircraftPerformance.txt\r\n'),
  };
  const page = await openTraffic(session, files);
  await tab(page, 'Sequence');
  await page.getByText('Speeds: AircraftPerformance.txt').waitFor();
  const lands: number[] = [];
  for (const profile of ['EDZZ/Fast.prf', 'EDZZ/Slow.prf']) {
    await page.locator('.picker-field.profile select').selectOption(profile);
    await settle(page);
    lands.push(seconds((await cells(page, 'MUS88'))[0]));
  }
  assert.ok(lands[1] > lands[0] + 120, String(lands));
  const usual = Math.floor(played().landings[0].at);
  assert.notEqual(lands[0], usual);
  // A package without a table doesn't fly with that of the one before.
  await page.evaluate(async () => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('EDZZ');
    for (const name of ['Sim', 'Slow', 'Odd']) await folder.removeEntry(name, { recursive: true });
  });
  await openFolder(page, {});
  await page.getByText('Speeds: VATSIM’s public table').waitFor();
  assert.equal(seconds((await cells(page, 'MUS88'))[0]), usual);
  await page.context().close();
});

test('the speeds of a type are set in the form of an aircraft, and the distances follow', async () => {
  const page = await openTraffic(session);
  const speed = (name: string) => page.getByLabel(name, { exact: true });
  const enter = async (name: string, text: string) => {
    await speed(name).fill(text);
    await speed(name).press('Enter');
    await settle(page);
  };
  await row(page, 'MUS31').click();
  const before = await cells(page, 'MUS31');
  await page.locator('summary', { hasText: 'Speed' }).click();
  await page.getByText('All 2 A320 · VATSIM’s public table').waitFor();
  assert.deepEqual([await speed('Descent at FL030').inputValue(), await speed('Climb at FL300').inputValue()], ['210', 'M.78']);

  await enter('Descent at FL030', 'fast');
  await page.getByRole('alert').getByText('Knots like 250, or a Mach number like M.78.').waitFor();
  await enter('Descent at FL030', '150');
  await page.getByText('All 2 A320 · set here').waitFor();
  await page.getByText('Lands at 100 kt').waitFor();
  const slower = await cells(page, 'MUS31');
  assert.ok(seconds(slower[0]) > seconds(before[0]) + 60, `${slower[0]} after ${before[0]}`);

  // A pilot who flies exactly as fast as the table says makes the distance surer.
  await enter('How much its speed may differ', '0');
  assert.notEqual((await cells(page, 'MUS31')).at(-1), slower.at(-1));
  let now = await saved(page);
  assert.deepEqual(now.gone, []);
  assert.deepEqual([now.come.length, now.plane('MUS31').variation, now.s.performance.get('A320')![0].descent], [1 + 9 + 1, 0, 150]);

  await tab(page, 'Sequence');
  await page.getByText('Speeds: VATSIM’s public table, A320 as set here').waitFor();
  await tab(page, 'Traffic');
  await page.locator('summary', { hasText: 'Speed' }).click();
  await page.getByRole('button', { name: 'Back to the usual speeds' }).click();
  await enter('How much its speed may differ', '');
  await page.getByText('All 2 A320 · VATSIM’s public table').waitFor();
  assert.deepEqual(await cells(page, 'MUS31'), before);
  now = await saved(page);
  assert.deepEqual([now.gone, now.come], [[], []]);
  await page.context().close();
});

test('all selected aircraft can fly exactly as fast as the table says', async () => {
  const page = await openTraffic(session);
  await page.locator('.map').focus();
  await click(page, plane('MUS12A'));
  await page.keyboard.down('Shift');
  await click(page, plane('MUS7'));
  await page.keyboard.up('Shift');
  await page.getByRole('heading', { name: '2 aircraft' }).waitFor();
  await setField(page, 'How much its speed may differ', '0');
  const { s, come } = await saved(page);
  assert.deepEqual([come, s.planes.map((p) => p.variation)], [['IASVARIATION:0', 'IASVARIATION:0'], [0, 0, null, null, null, null, null]]);
  await page.context().close();
});
