import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { formatCoord } from '../../src/core/geo/notation.ts';
import { routeText, type Plane } from '../../src/core/scenario/scenario.ts';
import { airlineOf, servicesAt } from '../../src/core/traffic/airlines.ts';
import { parkAt, parkedAt } from '../../src/core/traffic/parking.ts';
import { latin1, openScenario, textOf } from '../helpers.ts';
import { between, click, ESE, FILES, pixel, readFile, save, setField, start, type Session } from './browser.ts';
import { ALL, openTraffic, plane, point, row, saved, SCENARIO, taxis } from './traffic.ts';

/** New traffic that the app proposes, at the example airport under the name of one whose traffic it knows. */

const fix = (name: string) => [name, point(name).lat, point(name).lon];
const airway = (name: string, points: string[]) =>
  points.map((p, i) => [...fix(p), 14, name, 'H', ...[points[i - 1], points[i + 1]].flatMap((next) => (next ? [...fix(next), 0, 'Y'] : ['', '', '', '', '']))].join('\t'));
/** An arrival that comes in without a STAR, very high, and behind it a visual flight. */
const WITHOUT_STAR = `
PSEUDOPILOT:ALL
@N:XMP7:2000:1:55.1:3.0:43000:0:0:0
$FPXMP7:*A:I:A320:420:EDZH:::43000:EDDN:00:00:0:0::/v/:HAFEN WESTA
$ROUTE:[55.1,2.9] HAFEN WESTA ILS26
REQALT:WESTA:7000

PSEUDOPILOT:ALL
@N:DEABC:7000:1:55.1:3.0:2500:0:0:0
$FPDEABC:*A:V:C172:110:EDZH:::2500:EDDN:00:00:0:0::/v/:HAFEN WESTA
$ROUTE:[55.1,2.9] HAFEN WESTA ILS26
`;
const renamed = Object.fromEntries(Object.entries(ALL).map(([path, bytes]) => [path, latin1(textOf(bytes).replaceAll('EDZZ', 'EDDN'))])) as typeof ALL;
const KNOWN = {
  ...renamed,
  [SCENARIO]: latin1(
    textOf(renamed[SCENARIO])
      .replace('$FPMUS7:*A:I:B738:420:EDDN:::34000:EDZF:00:00:0:0::/v/:', '$FPMUS7:*A:I:B738:450:EDDN:1200:1200:34000:EDZF:1:30:3:0:EDZH:/v/ REG/DABCD:')
      .replace('5.5152433:6000:', '5.5152433:43000:') + WITHOUT_STAR.replaceAll('\n', '\r\n'),
  ),
  'EDZZ/NavData/isec.txt': latin1(''),
  'EDZZ/NavData/airway.txt': latin1([...airway('Z10', ['OSTRA', 'MITTA', 'FERNA']), ...airway('Z50', ['HAFEN', 'SUDEN'])].join('\r\n')),
};
const services = servicesAt('EDDN');
const leadIn = (stand: string) => taxis.find((t) => t.end === stand)!;
/** Ground Radar's list of two stands. The first one has this line. */
function standList(line: string): Uint8Array<ArrayBuffer> {
  const around = (stand: string) => {
    const { lat, lon } = parkAt(leadIn(stand), 15)!.at;
    return `STAND:EDDN:${stand.slice(1)}:${formatCoord(lat, 'lat')}:${formatCoord(lon, 'lon')}:20`;
  };
  return latin1([around('G3'), line, around('G4'), 'USE:A', 'CODE:C'].join('\r\n'));
}

let session: Session;
before(async () => {
  session = await start();
});
after(() => session.close());

/** What the form will add, as its empty fields say it. */
const proposed = (page: Page) => Promise.all(['Callsign', 'Aircraft type', /^(Destination|Departure airport)$/].map((label) => page.getByLabel(label, { exact: true }).getAttribute('placeholder')));
const chosen = (page: Page, label: string) => page.getByLabel(label, { exact: true }).locator('option:checked').textContent();
const isReal = ([callsign, type, airport]: (string | null | undefined)[]) =>
  services.some((s) => s.airline === airlineOf(callsign!) && s.airport.code === airport && [...s.airline.types, ...s.airline.longTypes].includes(type!));
const flight = (p: Plane) => [p.callsign, p.plan?.type, p.plan?.from === 'EDDN' ? p.plan.to : p.plan?.from];

test('a new departure is a flight that could be real, and another one with a click', async () => {
  const page = await openTraffic(session, KNOWN);
  await page.getByRole('button', { name: 'Add a departure' }).click();
  await page.getByRole('radio', { name: 'Runway 26' }).check();
  const seen = new Set<string>();
  for (let i = 0; i < 6; i++) {
    const now = await proposed(page);
    assert.ok(isReal(now), now.join(' '));
    assert.match((await chosen(page, 'SID'))!, /^Any · (NORDA|OSTRA|WESTA)1W$/);
    seen.add(now.join(' '));
    await page.getByRole('button', { name: 'Propose another flight' }).click();
  }
  assert.equal(seen.size, 6);

  await setField(page, 'Callsign', 'thy');
  assert.match(await page.getByLabel('Callsign').inputValue(), /^THY(\d{4}|\d[A-Z]{2})$/);
  await page.getByText('Istanbul').waitFor();
  assert.equal(await chosen(page, 'SID'), 'Any · OSTRA1W');
  await setField(page, 'Aircraft type', 'A333');
  const callsign = await page.getByLabel('Callsign').inputValue();
  await click(page, leadIn('G3').pts[1]);
  await page.getByRole('heading', { name: callsign }).waitFor();
  const { plane: at, gone, come } = await saved(page, KNOWN);
  const p = at(callsign);
  assert.deepEqual(gone, []);
  assert.equal(parkedAt(p, taxis)?.piece.end, 'G3');
  const line = come.find((text) => text.startsWith('$FP'))!;
  assert.equal(line, `$FP${callsign}:*A:I:A333:420:EDDN:::${p.plan?.cruise}:LTFM:00:00:0:0::/v/:OSTRA Z10 FERNA`, 'nothing of the similar flight that isn’t true for this one');
  assert.equal((Number(p.plan?.cruise) / 1000) % 2, 1, 'an odd level to the east');
  assert.deepEqual([routeText(p.route!), p.pilot, p.request], ['ZZ261 ZZ264 OSTRA/5000 MITTA FERNA', 'EDDN_P_TWR', plane('MUS7').request]);
  await page.context().close();
});

test('a new departure suits the stand under the pointer, by the list that the profile names', async () => {
  const types = (Wingspan: number) => latin1(JSON.stringify([{ ICAO: 'A388', Wingspan, Use: 'A' }]));
  const page = await openTraffic(session, {
    ...KNOWN,
    'EDZZ/TWR.prf': latin1('Plugins\tPlugin0\t\\EDZZ\\Plugins\\NIGHT\\GRplugin.dll\r\n'),
    'EDZZ/Plugins/NIGHT/GRpluginStands.txt': standList('CALLSIGN:WZZ'),
    'EDZZ/Plugins/NIGHT/ICAO_Aircraft.json': types(79.8),
    'EDZZ/Plugins/DAY/GRpluginStands.txt': standList('CALLSIGN:KLM'),
    'EDZZ/Plugins/DAY/ICAO_Aircraft.json': types(30),
  });
  const stand = page.locator('.field', { has: page.getByText('Stand', { exact: true }) }).locator('.control');
  const pointAt = async (name: string) => page.mouse.move(...(await pixel(page, leadIn(name).pts[1])));
  const add = page.getByRole('button', { name: 'Add a departure' });
  await add.click();
  assert.equal(await stand.innerText(), 'Any');
  const anywhere = await proposed(page);
  await pointAt('G4');
  await stand.getByText('G4 · airliners · code C').waitFor();
  assert.deepEqual(await proposed(page), anywhere, 'it suits this stand');
  await pointAt('G3');
  await stand.getByText('G3 · WZZ').waitFor();
  const [callsign] = await proposed(page);
  assert.match(callsign!, /^WZZ/);
  await page.mouse.wheel(0, -100);
  assert.equal(await stand.innerText(), 'G3 · WZZ', 'the pointer is still there');
  await click(page, leadIn('G3').pts[1]);
  await page.getByRole('heading', { name: callsign! }).waitFor();
  await page.getByRole('button', { name: 'Make it another flight' }).click();
  await page.getByRole('heading', { name: callsign! }).waitFor({ state: 'detached' });
  const { s } = await saved(page, KNOWN);
  assert.match(s.planes.find((p) => parkedAt(p, taxis)?.piece.end === 'G3')!.callsign, /^WZZ/, 'another flight for the same stand');

  await add.click();
  await setField(page, 'Aircraft type', 'A388');
  await pointAt('G4');
  await stand.getByText('G4 · code C · airliners').waitFor();
  assert.equal(await stand.locator('.unmet').innerText(), 'code C', 'what was asked for is too large');
  await page.getByRole('heading', { name: 'New departure' }).hover();
  await stand.getByText('Any').waitFor();
  await page.context().close();
});

test('without a SID, a new departure doesn’t fly the way of the similar flight', async () => {
  const page = await openTraffic(session, { ...KNOWN, [ESE]: latin1(textOf(FILES[ESE]).replaceAll('EDZZ', 'EDDN').replace(/^SID:.*\r?\n/gm, '')) });
  await page.getByRole('button', { name: 'Add a departure' }).click();
  const [callsign] = await proposed(page);
  await click(page, leadIn('G3').pts[1]);
  const { route, plan } = (await saved(page, KNOWN)).plane(callsign!);
  assert.deepEqual([route, plan?.route], [null, '']);
  await page.context().close();
});

test('the first departure of a scenario takes a runway of its setup', async () => {
  const text = textOf(KNOWN[SCENARIO]);
  const page = await openTraffic(session, { ...KNOWN, [SCENARIO]: latin1(text.slice(0, text.indexOf('PSEUDOPILOT:ALL\r\n@N'))) });
  await page.getByRole('button', { name: 'Add a departure' }).click();
  assert.match((await chosen(page, 'SID'))!, /1W$/);
  await page.context().close();
});

test('without a table of airways, new flights are like those that are there', async () => {
  const page = await openTraffic(session, { ...KNOWN, 'EDZZ/NavData/airway.txt': latin1('') });
  await page.getByRole('button', { name: 'Add a departure' }).click();
  assert.deepEqual(await proposed(page), ['XMP416', 'E190', 'EDZH']);
  assert.equal(await page.getByRole('button', { name: 'Propose another flight' }).count(), 0);
  await page.context().close();
});

test('on a way without a STAR, an arrival comes from that side and not above its level', async () => {
  const page = await openTraffic(session, KNOWN);
  await page.getByRole('button', { name: 'Add an arrival' }).click();
  await page.getByLabel('STAR and runway').selectOption({ label: '[55.1,2.9] · 26 (2)' });
  const [, , code] = await proposed(page);
  assert.ok(services.find((s) => s.airport.code === code)!.airport.lon < 10, `${code} isn’t in the east`);
  await setField(page, 'Departure airport', 'NORDA');
  const [callsign] = await proposed(page);
  await click(page, between(point('HAFEN'), point('WESTA'), 0.1));
  const { plan, altitude, squawk } = (await saved(page, KNOWN)).plane(callsign!);
  assert.deepEqual([plan?.rules, plan?.route, altitude, squawk], ['I', 'HAFEN', Number(plan?.cruise), '2000']);
  await page.context().close();
});

test('a chosen SID or STAR only gets flights from or to its side', async () => {
  const page = await openTraffic(session, KNOWN);
  await page.getByRole('button', { name: 'Add a departure' }).click();
  await page.getByRole('radio', { name: 'Runway 26' }).check();
  await page.getByLabel('SID').selectOption({ label: 'WESTA1W' });
  for (let i = 0; i < 5; i++) {
    const [, , code] = await proposed(page);
    assert.ok(services.find((s) => s.airport.code === code)!.airport.lon < 13, `${code} isn’t in the east`);
    await page.getByRole('button', { name: 'Propose another flight' }).click();
  }
  await page.getByRole('radio', { name: 'Runway 08' }).check();
  assert.equal(await chosen(page, 'SID'), 'WESTA1E', 'the one to the same point');

  await page.getByRole('button', { name: 'Add an arrival' }).click();
  await page.getByLabel('STAR and runway').selectOption({ label: 'SUDEN1E · 08' });
  await setField(page, 'Departure airport', 'ZZZZ');
  await page.getByRole('alert').getByText('No airport ZZZZ is known, so there is no route.').waitFor();
  await setField(page, 'Departure airport', 'EGSS');
  const [callsign] = await proposed(page);
  await click(page, between(point('ZZ421'), point('ZZ422'), 0.5));
  const { plane: at } = await saved(page, KNOWN);
  const p = at(callsign!);
  assert.deepEqual([p.plan?.from, p.plan?.to, p.plan?.route, routeText(p.route!)], ['EGSS', 'EDDN', 'HAFEN Z50 SUDEN SUDEN1E', 'ZZ422 ZZ423 ZZ424 ZZ425 ILS08']);
  await page.context().close();
});

test('aircraft that are there become other flights, at the same place and over the same SID or STAR', async () => {
  const page = await openTraffic(session, KNOWN);
  const before = openScenario(KNOWN[SCENARIO]).now().planes;
  const still = (p: Plane) => [p.lat, p.lon, p.start, p.pilot];
  await row(page, 'MUS12A').click();
  await page.getByRole('button', { name: 'Make it another flight' }).click();
  assert.equal(await chosen(page, 'SID'), 'OSTRA1W');
  await page.locator('.map').focus();
  await page.keyboard.press('Escape');
  await row(page, 'XMP415').click();
  await page.locator('.map').focus();
  await page.keyboard.press('f');
  await page.keyboard.press('f');
  await page.keyboard.down('Shift');
  await click(page, plane('MUS31'));
  await page.keyboard.up('Shift');
  await page.getByRole('button', { name: 'Make them other flights' }).click();
  await save(page);
  const { planes } = openScenario(await readFile(page, SCENARIO)).now();
  assert.deepEqual(planes.map(still), before.map(still));
  const renewed = planes.filter((p, i) => p.callsign !== before[i].callsign);
  assert.equal(renewed.length, 3);
  for (const p of renewed) assert.ok(isReal(flight(p)), flight(p).join(' '));
  assert.deepEqual(renewed.map((p) => p.altitude), [3, 3, Number(renewed[2].plan!.cruise)], 'the arrival was above any level');
  assert.deepEqual(renewed.map((p) => p.route!.slice(0, 3).map((r) => r.name).join(' ')), ['ZZ261 ZZ264 OSTRA', 'ZZ261 ZZ262 WESTA', 'ZZ410 ZZ411 ZZ412']);
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Undo' }).click();
  await save(page);
  assert.deepEqual(await readFile(page, SCENARIO), KNOWN[SCENARIO], 'undo and save give the original bytes');
  await page.context().close();
});
