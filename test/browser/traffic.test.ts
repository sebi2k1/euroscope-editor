import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { angleBetween, distance, towards } from '../../src/core/geo/coords.ts';
import { pathLength } from '../../src/core/geo/path.ts';
import { routeText, type Plane } from '../../src/core/scenario/scenario.ts';
import { descentAltitude } from '../../src/core/traffic/descent.ts';
import { parkedAt } from '../../src/core/traffic/parking.ts';
import { latin1, openScenario, textOf } from '../helpers.ts';
import { between, click, drag, ESE, FILES, newPage, now, openFolder, opened, pixel, readFile, save, SCT, setField, settle, start, type Session } from './browser.ts';
import { ALL, before26, changed, openTraffic, picker, plane, point, row, saved, SCENARIO, sct, taxis } from './traffic.ts';

/** Editing the traffic of a scenario, judged by the bytes that end up on disk. */

let session: Session;
before(async () => {
  session = await start();
});
after(() => session.close());

test('a parked aircraft is dragged to another stand and keeps its distance to the end', async () => {
  const page = await openTraffic(session);
  const p = plane('MUS12A');
  const g4 = taxis.find((t) => t.end === 'G4')!;
  await row(page, 'MUS12A').click();
  await page.getByRole('heading', { name: 'MUS12A' }).waitFor();
  await drag(page, p, between(g4.pts[0], g4.pts[1], 0.7));
  assert.equal(await page.getByLabel('Stand or holding point').inputValue(), 'G4');
  const { come, plane: at } = await saved(page);
  assert.equal(come.length, 1, 'only its own line changed');
  assert.match(come[0], /^@N:MUS12A:1000:1:55\.\d{7}:5\.\d{7}:3:0:\d+:0$/);
  const [was, is] = [parkedAt(p, taxis)!, parkedAt(at('MUS12A'), taxis)!];
  assert.equal(is.piece.end, 'G4');
  assert.ok(Math.abs(is.gap - was.gap) < 0.5);
  assert.ok(angleBetween(at('MUS12A').heading, is.heading) < 0.5, 'nose to the stand, like before');

  await setField(page, 'Stand or holding point', 'G7');
  assert.equal(parkedAt((await saved(page)).plane('MUS12A'), taxis)?.piece.end, 'G7');
  await setField(page, 'Stand or holding point', 'H99');
  await page.getByRole('alert').getByText('No stand or holding point is called “H99”.').waitFor();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Undo' }).click();
  await save(page);
  assert.deepEqual(await readFile(page, SCENARIO), ALL[SCENARIO], 'undo and save give the original bytes');
  await page.context().close();
});

test('the dot turns an aircraft, and so do the button and the field', async () => {
  const page = await openTraffic(session);
  await row(page, 'XMP415').click();
  await settle(page);
  const p = plane('XMP415');
  const [x, y] = await pixel(page, p);
  const angle = (p.heading * Math.PI) / 180;
  await page.mouse.move(x + 34 * Math.sin(angle), y - 34 * Math.cos(angle));
  await page.mouse.down();
  await page.mouse.move(x + 60, y, { steps: 5 });
  await page.mouse.up();
  const heading = async () => (await saved(page)).plane('XMP415').heading;
  assert.ok(angleBetween(await heading(), 90) < 1, 'to the right of the map');
  await page.getByRole('button', { name: 'Turn around' }).click();
  assert.ok(angleBetween(await heading(), 270) < 1);
  await setField(page, 'Heading', '45');
  const { come, plane: at } = await saved(page);
  assert.ok(angleBetween(at('XMP415').heading, 45) < 0.4);
  assert.equal(come.length, 1);
  await page.context().close();
});

test('SID and STAR of a flight are exchanged, with all that hangs on them', async () => {
  const page = await openTraffic(session);
  await row(page, 'MUS7').click();
  assert.equal(await page.getByLabel('SID').locator('option:checked').textContent(), 'OSTRA1W');
  await page.getByLabel('SID').selectOption({ label: 'NORDA1W' });
  await page.getByRole('radio', { name: 'Runway 08' }).check();
  assert.equal(await page.getByLabel('SID').locator('option:checked').textContent(), 'NORDA1E', 'the same point from the other runway');
  await page.locator('.map').focus();
  await page.keyboard.press('Escape');
  await row(page, 'MUS31').click();
  await page.getByLabel('STAR and runway').selectOption({ label: 'SUDEN1E · 08' });
  const { plane: at, come } = await saved(page);
  assert.ok(routeText(at('MUS7').route!).startsWith('ZZ081 ZZ082 NORDA'));
  assert.ok(at('MUS7').plan!.route.startsWith('NORDA'));
  const p = at('MUS31');
  assert.equal(p.plan?.route, 'HAFEN SUDEN SUDEN1E');
  assert.ok(routeText(p.route!).endsWith('ZZ424 ZZ425 ILS08'), routeText(p.route!));
  assert.deepEqual([p.start, p.plan?.type], [9, 'A320']);
  assert.ok(come.every((l) => /^(@N|\$FP|\$ROUTE|REQALT)/.test(l)), come.join('\n'));
  await page.context().close();
});

test('an arrival is dragged along its way, and passed points leave its route', async () => {
  const page = await openTraffic(session);
  await row(page, 'MUS31').click();
  await settle(page);
  await drag(page, plane('MUS31'), between(point('ZZ412'), point('ZZ413'), 0.5));
  let p = (await saved(page)).plane('MUS31');
  assert.equal(routeText(p.route!), 'ZZ413 ZZ414 ZZ415 ILS26');
  assert.deepEqual(p.request, { point: 'ZZ415', altitude: '3000' });
  // And back again, which brings them back.
  await drag(page, p, plane('MUS31'));
  p = (await saved(page)).plane('MUS31');
  assert.equal(routeText(p.route!), routeText(plane('MUS31').route!));
  await page.context().close();
});

test('the form says what the simulator does with an aircraft, and a copy of it comes after the others', async () => {
  const page = await openTraffic(session);
  await row(page, 'MUS12A').click();
  await setField(page, 'Requested altitude', '7000');
  await setField(page, 'Point for the requested altitude', 'OSTRA');
  await setField(page, 'Simulator route', 'zz261 ostra/7000');
  await setField(page, 'First pseudo pilot', 'EDZZ_P_GND');
  await setField(page, 'Pseudo pilots who see it', 'EDZZ_P_GND');
  await setField(page, 'Seconds until the pilot answers', 'soon');
  await page.getByRole('alert').getByText('Two numbers, like 1-2.').waitFor();
  await setField(page, 'Seconds until the pilot answers', '3-6');
  const { gone, come } = await saved(page);
  assert.deepEqual(gone, ['$ROUTE:ZZ261 ZZ264 OSTRA MITTA FERNA', 'REQALT::5000', 'PSEUDOPILOT:ALL', 'DELAY:1:2', 'INITIALPSEUDOPILOT:EDZZ_P_TWR']);
  assert.deepEqual(come, ['$ROUTE:ZZ261 OSTRA/7000', 'DELAY:3:6', 'REQALT:OSTRA:7000', 'PSEUDOPILOT:EDZZ_P_GND', 'INITIALPSEUDOPILOT:EDZZ_P_GND']);

  await page.locator('.map').focus();
  await page.keyboard.press('Escape');
  await row(page, 'MUS88').click();
  await setField(page, 'Altitude at the start', '6000');
  await page.getByRole('button', { name: 'Add another one like it' }).click();
  const { s, plane: at } = await saved(page);
  assert.equal(s.planes.length, before26.now().planes.length + 1);
  // The last one there was starts in minute 9.
  assert.deepEqual([at('MUS88').altitude, at('MUS89').altitude, at('MUS89').start], [6000, 6000, 15]);
  assert.deepEqual([at('MUS89').plan, at('MUS89').route, at('MUS89').request], [at('MUS88').plan, at('MUS88').route, at('MUS88').request]);
  await page.context().close();
});

test('several aircraft are chosen with Shift, moved in time and deleted', async () => {
  const page = await openTraffic(session);
  await row(page, 'MUS88').click();
  await page.locator('.map').focus();
  await page.keyboard.press('Escape');
  await row(page, 'MUS88').click({ modifiers: ['Shift'] });
  await page.locator('.map').focus();
  await page.keyboard.press('f');
  await page.keyboard.press('f');
  await page.keyboard.down('Shift');
  await click(page, plane('MUS31'));
  await page.keyboard.up('Shift');
  await page.getByRole('heading', { name: '2 aircraft' }).waitFor();
  await setField(page, 'Start this much later', '5');
  await setField(page, 'Start this much later', '-20');
  await page.getByRole('alert').getByText('before minute 0').waitFor();
  const { plane: at } = await saved(page);
  assert.deepEqual(['MUS88', 'XMP20K', 'MUS31'].map((c) => at(c).start), [5, 6, 14]);
  await page.locator('.map').focus();
  await page.keyboard.press('Delete');
  await page.getByRole('heading', { name: 'EDZZ_TWR_26' }).waitFor();
  const { s, come } = await saved(page);
  assert.deepEqual([s.planes.map((p) => p.callsign), come], [['MUS12A', 'MUS7', 'XMP415', 'XMP20K', 'FOLLOW1'], []]);
  await page.context().close();
});

test('the setup takes runways, controllers, SIDs and holdings', async () => {
  const page = await openTraffic(session);
  await page.getByRole('tab', { name: 'Setup' }).click();
  await setField(page, 'Elevation of the airport', '7');
  await page.getByRole('button', { name: 'Remove runway 08' }).click();
  await page.getByRole('button', { name: 'Add runway 08' }).click();
  await setField(page, 'New controller', 'edzz_del');
  await setField(page, 'Frequency of EDZZ_DEL', '121.650');
  await page.getByRole('button', { name: 'Remove EDZZ_APP' }).click();
  await page.getByLabel('Add a SID or STAR').selectOption({ label: 'SUDEN1W' });
  await page.getByRole('button', { name: 'Add all SIDs of runway 08' }).click();
  await setField(page, 'New holding', 'norda');
  await page.getByRole('radio', { name: 'Left turns' }).first().check();
  const { s } = await saved(page);
  assert.equal(s.altitude?.feet, 7);
  assert.deepEqual(s.ils.map((i) => i.runway), ['26', '08']);
  assert.ok(distance(s.ils[1], sct.runways[0].ends.find((e) => e.name === '08')!) < 0.1);
  assert.deepEqual(s.controllers.map((c) => [c.callsign, c.frequency]), [['EDZZ_GND', '121.900'], ['EDZZ_DEL', '121.650']]);
  assert.deepEqual(s.routes.map((r) => r.name), ['NORDA1W', 'OSTRA1W', 'SUDEN1W', 'NORDA1E', 'OSTRA1E', 'WESTA1E']);
  assert.deepEqual(s.holdings.map((h) => [h.point, h.course, h.turn]), [['SUDEN', '350', '-1'], ['NORDA', '360', '1']]);
  assert.deepEqual(s.bad, []);
  await page.context().close();
});

test('checks find what the sector file doesn’t know, and repair it', async () => {
  const broken = textOf(ALL[SCENARIO]).replace('$ROUTE:ZZ411 ZZ414', '$ROUTE:ZZ411 OLD12').replace('EDZZ_GND:121.900', 'EDZZ_GND:121.800');
  const { page } = await opened(session, { ...ALL, [SCENARIO]: latin1(broken) });
  await picker(page).selectOption(SCENARIO);
  await page.getByRole('tab', { name: 'Checks, 2' }).click();
  await page.getByRole('button', { name: 'OLD12: MUS88' }).click();
  await page.getByRole('tab', { name: 'Traffic' }).click();
  await page.getByRole('heading', { name: 'MUS88' }).waitFor();
  await page.getByRole('tab', { name: 'Checks, 2' }).click();
  await page.getByRole('button', { name: 'Take 121.900' }).click();
  await page.getByRole('tab', { name: 'Checks, 1' }).waitFor();
  await save(page);
  assert.ok((await now(page, SCENARIO)).includes('CONTROLLER:EDZZ_GND:121.900'));
  await page.context().close();
});

test('traffic in the air can be edited without any ground layout', async () => {
  const text = textOf(ALL[SCENARIO]);
  const start = text.indexOf('PSEUDOPILOT:ALL\r\n@N:MUS12A');
  const air = text.slice(0, start) + text.slice(text.indexOf('PSEUDOPILOT:ALL\r\n@N:MUS88'), text.indexOf('; Follow-me'));
  const { page } = await newPage(session);
  await openFolder(page, { [SCENARIO]: latin1(air), [SCT]: FILES[SCT] });
  await picker(page).selectOption(SCENARIO);
  await row(page, 'MUS88').click();
  await settle(page);
  await drag(page, plane('MUS88'), towards(plane('MUS88'), 180, 4000));
  await save(page);
  const p = openScenario(await now(page, SCENARIO)).plane('MUS88');
  assert.ok(distance(p, plane('MUS88')) > 3000);
  await page.context().close();
});

test('a value that an aircraft didn’t have yet is written once', async () => {
  const page = await openTraffic(session);
  await row(page, 'MUS12A').click();
  await setField(page, 'Start minute', '5');
  assert.deepEqual((await saved(page)).come, ['START:5']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await save(page);
  assert.deepEqual(await readFile(page, SCENARIO), ALL[SCENARIO], 'it was one step');
  await page.context().close();
});

test('an arrival that isn’t told to descend isn’t told so by moving it', async () => {
  const files = changed(['START:9\r\nDELAY:1:2\r\nREQALT:ZZ415:3000\r\n', 'START:9\r\nDELAY:1:2\r\n']);
  const page = await openTraffic(session, files);
  await row(page, 'MUS31').click();
  await settle(page);
  await drag(page, plane('MUS31'), between(point('ZZ412'), point('ZZ413'), 0.5));
  await page.getByLabel('STAR and runway').selectOption({ label: 'SUDEN1E · 08' });
  const { plane: at, come } = await saved(page, files);
  assert.equal(landsHere(at('MUS31')), 'ILS08');
  assert.deepEqual([at('MUS31').request, come.filter((l) => l.startsWith('REQALT'))], [null, []]);
  // Heights that would put it on the ground are refused.
  await setField(page, 'Altitude at the start', '100');
  await page.getByRole('alert').getByText('That is on the ground. The airport is at 3 ft.').waitFor();
  await page.locator('[aria-label="Save"][aria-disabled]').waitFor();
  await page.context().close();
});
const landsHere = (p: Plane) => p.route!.at(-1)!.name;

test('the point for a requested altitude goes with its SID', async () => {
  const files = changed(['START:4\r\nDELAY:1:2\r\nREQALT::5000', 'START:4\r\nDELAY:1:2\r\nREQALT:OSTRA:5000']);
  const page = await openTraffic(session, files);
  await row(page, 'MUS7').click();
  await page.getByLabel('SID').selectOption({ label: 'WESTA1W' });
  assert.deepEqual((await saved(page, files)).plane('MUS7').request, { point: 'WESTA', altitude: '5000' });
  await page.context().close();
});

test('the form for a SID shows what is flown, also without a way to the same point', async () => {
  const files = { ...ALL, [ESE]: latin1(textOf(FILES[ESE]).replace('SID:EDZZ:08:OSTRA1E:ZZ081 OSTRA\r\n', '')) };
  assert.ok(files[ESE].length < FILES[ESE].length);
  const page = await openTraffic(session, files);
  const shown = async () => [await page.getByRole('radio', { name: 'Runway 08' }).isChecked(), await page.getByLabel('SID').locator('option:checked').textContent()];
  // A new departure takes one of the other runway.
  await page.getByRole('button', { name: 'Add a departure' }).click();
  await page.getByLabel('SID').selectOption({ label: 'OSTRA1W' });
  await page.getByRole('radio', { name: 'Runway 08' }).check();
  assert.deepEqual(await shown(), [true, 'NORDA1E']);
  await click(page, taxis.find((t) => t.end === 'G3')!.pts[1]);
  const callsign = await page.getByLabel('Callsign').inputValue();
  assert.deepEqual(await shown(), [true, 'NORDA1E']);
  assert.ok(routeText((await saved(page)).plane(callsign).route!).startsWith('ZZ081 ZZ082 NORDA'));
  // For one that is there it is left open, and undoing shows the old one again.
  await page.locator('.map').focus();
  await page.keyboard.press('Escape');
  await row(page, 'MUS7').click();
  await page.getByRole('radio', { name: 'Runway 08' }).check();
  assert.deepEqual(await shown(), [true, '–']);
  await page.getByLabel('SID').selectOption({ label: 'NORDA1E' });
  await page.getByRole('button', { name: 'Undo' }).click();
  await settle(page);
  assert.deepEqual(await shown(), [false, 'OSTRA1W']);
  await page.context().close();
});

test('an arrival keeps its height and its unknown points if the setup lacks its runway', async () => {
  const files = changed(['ILS26:55.2040556:5.4402117:55.2000000:5.4000000\r\n', ''], ['$ROUTE:ZZ410 ZZ411 ZZ412 ZZ413 ZZ414 ZZ415 ILS26', '$ROUTE:OLD12 ZZ410 ZZ411 ZZ412 ZZ413 ZZ414 ZZ415 ILS26']);
  const page = await openTraffic(session, files);
  await row(page, 'MUS31').click();
  await settle(page);
  const p = plane('MUS31');
  await drag(page, p, towards(p, 180, 3000));
  let moved = (await saved(page, files)).plane('MUS31');
  assert.equal(routeText(moved.route!), 'OLD12 ZZ410 ZZ411 ZZ412 ZZ413 ZZ414 ZZ415 ILS26');
  await drag(page, moved, between(point('ZZ413'), point('ZZ414'), 0.5));
  moved = (await saved(page, files)).plane('MUS31');
  const end = sct.runways[0].ends.find((e) => e.name === '26')!;
  assert.equal(moved.altitude, descentAltitude(pathLength([moved, point('ZZ414'), point('ZZ415'), end]), 3));
  await page.context().close();
});

test('the flight plan takes over after the SID that leads to it, and in the air where the route meets it', async () => {
  const [from, to] = ['5000:0:908:0\r\n$FPMUS88:*A:I:A321:420:EDZH:::36000:EDZZ:00:00:0:0::/v/:HAFEN SUDEN SUDEN1W\r\nSIMDATA:MUS88:*:*:25:1:0.010\r\n$ROUTE:ZZ411 ZZ414 ZZ415 ILS26', '5000:0:908:0\r\n$FPMUS88:*A:I:A321:420:EDZZ:::36000:EDZF:00:00:0:0::/v/:OSTRA Z10 FERNA\r\nSIMDATA:MUS88:*:*:25:1:0.010\r\n$ROUTE:'];
  for (const [callsign, files, renewed] of [
    ['XMP415', changed(['ZZ261 ZZ262 WESTA HAFEN', 'ZZ261 ZZ263 NORDA']), 'ZZ261 ZZ262 WESTA HAFEN'],
    ['MUS88', changed([from, `${to}ZZ261 ZZ264 OSTRA/5000 SUDEN`]), 'ZZ261 ZZ264 OSTRA/5000 MITTA FERNA'],
    ['MUS88', changed([from, `${to}ZZ264 OSTRA/5000 SUDEN`]), 'ZZ264 OSTRA/5000 MITTA FERNA'],
    ['MUS88', changed([from, `${to}MITTA SUDEN`]), 'MITTA FERNA'],
    ['MUS88', changed([from, `${to}SUDEN HAFEN`]), 'OSTRA MITTA FERNA'],
  ] as const) {
    const page = await openTraffic(session, files);
    await row(page, callsign).click();
    await page.getByRole('button', { name: 'Take over the flight plan' }).click();
    assert.equal(routeText((await saved(page, files)).plane(callsign).route!), renewed);
    await page.context().close();
  }
});
