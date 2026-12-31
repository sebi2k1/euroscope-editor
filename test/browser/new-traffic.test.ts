import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { angleBetween, bearing, distance, type LatLon } from '../../src/core/geo/coords.ts';
import { pathLength } from '../../src/core/geo/path.ts';
import { routeText } from '../../src/core/scenario/scenario.ts';
import { descentAltitude } from '../../src/core/traffic/descent.ts';
import { parkedAt } from '../../src/core/traffic/parking.ts';
import { latin1, textOf } from '../helpers.ts';
import { between, click, drag, FILES, SCT, setField, settle, start, type Session } from './browser.ts';
import { ALL, changed, openTraffic, plane, point, row, saved, SCENARIO, sct, taxis } from './traffic.ts';

/** Adding departures and arrivals to a scenario, judged by the bytes that end up on disk. */

let session: Session;
before(async () => {
  session = await start();
});
after(() => session.close());

test('a new departure stands at the stand, flies the chosen SID and is otherwise like the others', async () => {
  const page = await openTraffic(session);
  await page.locator('.map').focus();
  await page.keyboard.press('d');
  await page.getByRole('heading', { name: 'New departure' }).waitFor();
  await page.getByRole('radio', { name: 'Runway 08' }).check();
  await page.getByLabel('SID').selectOption({ label: 'WESTA1E' });
  await page.getByRole('button', { name: 'XMP415' }).waitFor();
  await setField(page, 'Start minute', '12');
  const g3 = taxis.find((t) => t.end === 'G3')!;
  await click(page, g3.pts[1]);
  await page.getByRole('heading', { name: 'XMP416' }).waitFor();
  await page.keyboard.type('NEW1');
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'NEW1' }).waitFor();
  const { s, plane: at, gone } = await saved(page);
  assert.deepEqual(gone, [], 'nothing that was there has changed');
  assert.equal(s.planes.length, 8);
  const p = at('NEW1');
  assert.equal(parkedAt(p, taxis)?.piece.end, 'G3');
  assert.deepEqual([p.start, p.plan?.type, p.plan?.from, p.plan?.to, p.plan?.route, routeText(p.route!), p.pilot], [12, 'E190', 'EDZZ', 'EDZH', 'WESTA Z20 HAFEN', 'ZZ081 ZZ083 WESTA HAFEN', 'EDZZ_P_TWR']);
  await page.keyboard.press('Control+z');
  await page.context().close();
});

test('a departure on a taxiway faces the way to its runway', async () => {
  const page = await openTraffic(session);
  const [a] = taxis.filter((t) => t.name === 'A');
  const place = between(a.pts[0], a.pts[1], 0.6);
  const east = bearing(a.pts[0], a.pts[1]);
  for (const [runway, heading] of [['26', east], ['08', (east + 180) % 360]] as const) {
    await page.getByRole('button', { name: 'Add a departure' }).click();
    await page.getByRole('radio', { name: `Runway ${runway}` }).check();
    await click(page, place);
    const field = Number(await page.getByRole('textbox', { name: 'Heading' }).inputValue());
    assert.ok(angleBetween(field, heading) < 1, `${runway}: ${field} instead of ${heading}`);
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
  }
  await page.context().close();
});

test('a new arrival flies the chosen STAR from where it starts', async () => {
  const page = await openTraffic(session);
  await page.locator('.map').focus();
  await page.keyboard.press('a');
  await page.getByRole('heading', { name: 'New arrival' }).waitFor();
  const ways = page.getByLabel('STAR and runway');
  assert.deepEqual(await ways.locator('option').allTextContents(), ['SUDEN1W · 26 (2)', 'SUDEN1W · 26 (1)', 'SUDEN1E · 08', 'Final · 26', 'Final · 08']);
  await ways.selectOption({ label: 'SUDEN1E · 08' });
  await click(page, between(point('ZZ421'), point('ZZ422'), 0.5));
  const callsign = await page.getByLabel('Callsign').inputValue();
  assert.match(callsign, /^(MUS|XMP)\d+/);
  const { plane: at, gone } = await saved(page);
  assert.deepEqual(gone, []);
  const p = at(callsign);
  assert.equal(routeText(p.route!), 'ZZ422 ZZ423 ZZ424 ZZ425 ILS08');
  assert.deepEqual([p.plan?.to, p.plan?.route], ['EDZZ', 'HAFEN SUDEN SUDEN1E']);
  assert.ok(angleBetween(p.heading, bearing(p, point('ZZ422'))) < 0.5, 'it flies to the next point');
  assert.ok(distance(p, between(point('ZZ421'), point('ZZ422'), 0.5)) < 200);
  const left = pathLength([p, ...['ZZ422', 'ZZ423', 'ZZ424', 'ZZ425'].map(point), sct.runways[0].ends.find((e) => e.name === '08')!]);
  assert.equal(p.altitude, Math.min(6000, descentAltitude(left, 3)), 'like the others, but never above the glide path');
  assert.equal(p.request?.point, 'ZZ425', 'the last point before the runway');

  // The next one on the same way comes later by itself.
  await page.keyboard.press('Escape');
  await page.locator('.map').focus();
  await page.keyboard.press('a');
  await click(page, between(point('ZZ421'), point('ZZ422'), 0.5));
  assert.ok(Number(await page.getByLabel('Start minute').inputValue()) > p.start);
  await page.context().close();
});

test('traffic can also start on the runway, as if it had just landed', async () => {
  const page = await openTraffic(session);
  await page.locator('.map').focus();
  await page.keyboard.press('a');
  await page.keyboard.press('f');
  const [end] = sct.runways[0].ends.filter((e) => e.name === '26');
  const other = sct.runways[0].ends.find((e) => e !== end)!;
  await click(page, between(end, other, 0.4));
  await page.getByText('Arrival, landed').waitFor();
  const callsign = await page.getByLabel('Callsign').inputValue();
  const p = (await saved(page)).plane(callsign);
  assert.deepEqual([p.altitude, routeText(p.route!), p.start, p.request], [3, 'ILS26', 0, null]);
  assert.ok(angleBetween(p.heading, bearing(end, other)) < 0.5, 'along the runway');
  await page.context().close();
});

test('the first arrival in the air isn’t taken for one on the ground', async () => {
  const text = textOf(ALL[SCENARIO]);
  const files = { ...ALL, [SCENARIO]: latin1(text.slice(0, text.indexOf('PSEUDOPILOT:ALL\r\n@N:MUS88')) + text.slice(text.indexOf('; Follow-me'))) };
  const page = await openTraffic(session, files);
  const add = async (way: string, at: LatLon) => {
    await page.getByRole('button', { name: 'Add an arrival' }).click();
    await page.getByLabel('STAR and runway').selectOption({ label: way });
    // The runway is only a dot at the end of the way until one looks at the airport.
    if (way.startsWith('Final')) await page.getByRole('button', { name: 'Fit the whole airport' }).click();
    await click(page, at);
    return page.getByLabel('Callsign').inputValue();
  };
  const [a, b] = ['26', '08'].map((name) => sct.runways[0].ends.find((e) => e.name === name)!);
  const first = await add('Final · 26', between(a, b, 0.4));
  await page.getByText('Arrival, landed').waitFor();
  const second = await add('SUDEN1W · 26', between(point('ZZ411'), point('ZZ412'), 0.5));
  const { plane: at } = await saved(page, files);
  assert.equal(at(first).altitude, 3);
  const left = pathLength([at(second), ...['ZZ412', 'ZZ413', 'ZZ414', 'ZZ415'].map(point), a]);
  assert.equal(at(second).altitude, descentAltitude(left, 3));
  assert.equal(at(second).request?.point, 'ZZ415');
  await page.context().close();
});

test('close to the runway an arrival is low, however high it was before', async () => {
  const files = changed([':6000:0:3992:0', ':24000:0:3992:0'], ['ZZ413 ZZ414 ZZ415 ILS26\r\nSTART:9', 'ZZ413 ZZ414 ZZ415 ILS26\r\nSTART:9']);
  const page = await openTraffic(session, files);
  const end = sct.runways[0].ends.find((e) => e.name === '26')!;
  await row(page, 'MUS31').click();
  await settle(page);
  // A small way along its STAR it keeps its height as far as a 3° descent allows, and the order for the last point.
  await drag(page, plane('MUS31'), between(point('ZZ412'), point('ZZ413'), 0.5));
  let p = (await saved(page, files)).plane('MUS31');
  assert.equal(p.altitude, descentAltitude(pathLength([p, ...['ZZ413', 'ZZ414', 'ZZ415'].map(point), end]), 3));
  assert.deepEqual(p.request, { point: 'ZZ415', altitude: '3000' });
  const near = between(point('ZZ415'), end, 0.8);
  await page.locator('.map').focus();
  await page.keyboard.press('f');
  await page.keyboard.press('f');
  await drag(page, p, near);
  p = (await saved(page, files)).plane('MUS31');
  assert.equal(p.altitude, descentAltitude(distance(p, end), 3));
  assert.deepEqual([routeText(p.route!), p.request, p.altitude < 1300], ['ILS26', null, true], 'nothing takes it up to 3000 ft again');
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Undo' }).click();

  await page.getByLabel('STAR and runway').selectOption({ label: 'Final · 26' });
  p = (await saved(page, files)).plane('MUS31');
  assert.ok(Math.abs(distance(p, end) / 1852 - 25) < 0.2);
  assert.deepEqual([p.altitude, p.request], [7000, { point: '', altitude: '3000' }]);
  await page.context().close();
});

/** The example with a second airport, whose runways have the same names and lie closer to where the arrivals start. */
const TWO = {
  ...ALL,
  [SCT]: latin1(
    textOf(FILES[SCT])
      .replace('[RUNWAY]', 'EDZH 119.500 N055.07.07.300 E005.31.12.000 D\r\n\r\n[RUNWAY]\r\n08  26  080 260 N055.07.00.000 E005.30.00.000 N055.07.14.600 E005.32.24.762 EDZH Hafen'),
  ),
};

test('a missing runway comes from the airport of the scenario, a new scenario from the one on the map', async () => {
  const files = { ...TWO, ...changed(['ILS26:55.2040556:5.4402117:55.2000000:5.4000000\r\n', '']), [SCT]: TWO[SCT] };
  const page = await openTraffic(session, files);
  await page.getByRole('tab', { name: /Checks/ }).click();
  await page.getByRole('button', { name: 'Add it' }).click();
  const { s } = await saved(page, files);
  const ils = s.ils.find((i) => i.runway === '26')!;
  assert.ok(distance(ils, sct.runways[0].ends.find((e) => e.name === '26')!) < 1);
  await page.getByRole('tab', { name: 'Traffic' }).click();
  await page.locator('.picker-field.airport select, .picker-field select').first().selectOption('EDZH');
  await page.getByRole('button', { name: 'New scenario' }).click();
  await page.getByText('Set the elevation of EDZH first.').waitFor();
  await page.context().close();
});

test('a new flight that can’t be added keeps what was typed for it', async () => {
  const page = await openTraffic(session);
  const stand = taxis.find((t) => t.end === 'G3')!.pts[1];
  await page.getByRole('button', { name: 'Add a departure' }).click();
  const typed = { Callsign: 'MUS7', 'Aircraft type': 'C130', Destination: 'EDZF', 'Start minute': '12' };
  for (const [label, value] of Object.entries(typed)) await setField(page, label, value.toLowerCase());
  await click(page, stand);
  await page.getByRole('alert').getByText('MUS7 is already in this scenario.').waitFor();
  assert.deepEqual(await Promise.all(Object.keys(typed).map((label) => page.getByLabel(label, { exact: true }).inputValue())), Object.values(typed));
  await setField(page, 'Start minute', 'soon');
  await page.getByRole('alert').getByText('Give a whole number.').waitFor();
  await setField(page, 'Callsign', 'MUS9');
  await click(page, stand);
  await page.getByRole('heading', { name: 'MUS9' }).waitFor();
  const { start, plan } = (await saved(page)).plane('MUS9');
  assert.deepEqual([start, plan?.type, plan?.to], [12, 'C130', 'EDZF']);
  await page.context().close();
});

test('a new flight like one with the squawk of vehicles gets another', async () => {
  const files = changed(['@N:XMP20K:1000:', '@N:XMP20K:0000:'], ['@N:MUS88:1000:', '@N:MUS88:0000:']);
  const page = await openTraffic(session, files);
  await page.getByText('EDZZ · 7 aircraft · 9 min').waitFor();
  assert.deepEqual(await row(page, 'XMP20K').locator('span').allTextContents(), ['XMP20K', '6′', 'AT76', 'SUDEN1W', 'EDZH'], 'an arrival, not a vehicle');
  await page.locator('.map').focus();
  await page.keyboard.press('a');
  await page.getByLabel('STAR and runway').selectOption({ label: 'SUDEN1W · 26 (2)' });
  await click(page, between(point('ZZ411'), point('ZZ414'), 0.5));
  const callsign = await page.getByLabel('Callsign').inputValue();
  assert.equal((await saved(page, files)).plane(callsign).squawk, '1000');
  await page.context().close();
});
