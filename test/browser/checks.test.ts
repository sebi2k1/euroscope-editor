import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import type { LatLon } from '../../src/core/geo/coords.ts';
import { latin1, textOf } from '../helpers.ts';
import { ASR, at, ESE, ese, FILES, now, opened, openScreen, pixel, save, SCT, sct, type Session, settle, start } from './browser.ts';

/** Mistakes in a package: the checks name them, lead to them and repair what has one obvious answer. */

let session: Session;
before(async () => {
  session = await start();
});
after(() => session.close());

type Slip = readonly [right: string, wrong: string];

function withSlips(text: string, slips: readonly Slip[]): string {
  return slips.reduce((before, [right, wrong]) => {
    assert.ok(before.includes(right), right);
    return before.replace(right, wrong);
  }, text);
}

const A3 = 'TAXI:A3:15:1:A3\r\nCOORD:N055.12.01.249:E005.25.14.247\r\nCOORD:N055.12.04.434:E005.25.13.265\r\n\r\n';
const [G3, G3_START, G3_END] = ['TAXI:B/G3:10:1:G3\r\n', 'COORD:N055.11.57.297:E005.25.10.872\r\n', 'COORD:N055.11.55.004:E005.25.11.579\r\n'];
const V1_CORNER = 'COORD:N055.11.51.641:E005.24.57.115\r\n';
const [B, B_START, B_END, V1_START] = ['TAXI:B:15:1\r\n', 'COORD:N055.11.55.500:E005.24.53.055\r\n', 'COORD:N055.11.56.062:E005.24.58.623\r\n', 'COORD:N055.11.55.781:E005.24.55.839\r\n'];

/** The example comes with two of its own: B2 ends 2 m from A, and V1 touches B between two ends. */
const RIGHT = ese.replace('COORD:N055.12.04.555:E005.25.47.673', 'COORD:N055.12.04.618:E005.25.47.653').replace(B + B_START + B_END, `${B}${B_START}${V1_START}\r\n${B}${V1_START}${B_END}`);

const REPAIRED: readonly Slip[] = [
  ['EXIT:08:A5:RIGHT:15', 'EXIT:08:A5:LEFT:15'],
  [G3 + G3_START + G3_END, G3 + G3_END + G3_START],
  [A3, A3 + A3],
  [V1_CORNER, V1_CORNER + V1_CORNER],
  ['TAXI:A2:30:1:A2', 'TAXI:X:15:1\r\n\r\nTAXI:A2:30:1:A2'],
  ['TAXI:B/G5:10:1:G5\r\nCOORD:N055.11.58.701:', 'TAXI:B/G5:10:1:G5\r\nCOORD:N055.11.58.731:'],
  ['TAXI:B/G6:10:1:G6\r\nCOORD:N055.11.59.318:', 'TAXI:B/G6:10:1:G6\r\nCOORD:N055.11.59.348:'],
];

const ONLY_TOLD: readonly Slip[] = [
  ['TAXI:B/G7:10:1:G7', 'TAXI:B/G7:10:1:G8'],
  ['TAXI:A5:15:1:A5', 'TAXI:A5:fast:1:A5'],
  ['TAXI:B/G1:10:1:G1', 'TAXI:B/G1:10:0:G1'],
  ['TAXI:V1:20:2', 'TAXI:V1:20:7'],
  ['EXIT:26:A2:LEFT:50', 'EXIT:27:A2:LEFT:50'],
  ['EXIT:26:A3:LEFT:15\r\nCOORD:N055.12.07.300:', 'EXIT:26:A3:LEFT:15\r\nCOORD:N055.12.05.300:'],
  ['EXIT:26:A1:LEFT:15\r\nCOORD:N055.12.00.000:E005.24.00.000\r\nCOORD:N055.11.57.134:', 'EXIT:26:A1:LEFT:15\r\nCOORD:N055.12.00.000:E005.24.00.000\r\nCOORD:N055.11.57.934:'],
  ['[GROUND]\r\n', '[GROUND]\r\nCOORD:N055.12.00.000:E005.24.00.000\r\nHOLD:A1:N055.12.00.000\r\n'],
];

const ON_THE_MAP: readonly Slip[] = [
  ['zzApron N055', 'zzAprn N055'],
  ['N055.12.04.366 E005.25.12.597', 'N055.12.04,366 E005.25.12.597'],
  ['[REGIONS]\r\n', '[REGIONS]\r\nREGIONNAME EDZZ Patch\r\nzzGrass N055.12.10.000 E005.24.10.000\r\nN055.12.11.000 E005.24.10.000\r\nN055.12.xx E005.24.00.000\r\n'],
  ['[HIGH AIRWAY]\r\n', '[HIGH AIRWAY]\r\nZ30 OSTRA OSTRA NOWHR NOWHR\r\n'],
  ['[RUNWAY]\r\n', '[RUNWAY]\r\n09  27\r\n'],
  ['[LABELS]\r\n', '[LABELS]\r\nTerminal N055.12.00.000 E005.24.00.000 zzRed\r\n'],
];

const FILES_WITH_SLIPS = {
  ...FILES,
  [ESE]: latin1(withSlips(ese, [...REPAIRED, ...ONLY_TOLD])),
  [SCT]: latin1(withSlips(sct, ON_THE_MAP)),
  [ASR]: latin1(`${textOf(FILES[ASR])}\r\nRegions:EDZZ Pond:polygon\r\n`),
};

async function openedWithSlips() {
  const { page, errors } = await opened(session, FILES_WITH_SLIPS);
  await openScreen(page, ASR);
  await page.getByRole('tab', { name: 'Checks' }).click();
  return { page, errors };
}

const findings = (page: Page) =>
  page.locator('.rule').evaluateAll((rules) => rules.flatMap((rule) => [...rule.querySelectorAll('.finding')].map((f) => `${rule.querySelector('.name')!.textContent}: ${f.textContent}`)));

test('the checks name every mistake in a package, and what they repair is as it was before', async () => {
  const { page, errors } = await openedWithSlips();
  assert.deepEqual(await findings(page), [
    'Fewer than two points: X has no points.',
    'Exit on the wrong side: Exit 08 A5 says LEFT but leaves to the right.',
    'End touches the middle of a piece: V1 ends on B, between two of its ends.',
    'Ends nearly meet: B2 ends 2.0 m from A.',
    'Ends nearly meet: B/G5 (G5) ends 0.9 m from B.',
    'Ends nearly meet: B/G6 (G6) ends 0.9 m from B.',
    'No usable speed: A5 (A5): speed “fast”',
    'Usage flag 0: B/G1 (G1)',
    'End name at the connected end: G3 is the end of B/G3, but the loose end is the other one.',
    'Same piece twice: A3 (A3) and A3 (A3)',
    'Exit starts beside the runway: Exit 26 A3 starts 61 m beside the centreline.',
    'Exit for an unknown runway: Exit 27 A2: no runway “27” here.',
    'Line not in the format: [GROUND] line 24: This coordinate comes before any TAXI or EXIT line.',
    'Line not in the format: [GROUND] line 25: EuroScope doesn’t define this kind of line in [GROUND].',
    'Line not in the format: [REGIONS] line 105: This line can’t be read as a position.',
    'Line not in the format: [GEO] line 98: This line can’t be read as two positions.',
    'Line not in the format: [HIGH AIRWAY] line 67: This line names a point that isn’t defined in the file.',
    'Line not in the format: [LABELS] line 189: This label can’t be read.',
    'Line not in the format: [RUNWAY] line 29: This runway can’t be read.',
    'Colour not defined: “zzAprn” on 1 line, first line 169',
    'Region with fewer than three points: EDZZ Patch, line 103',
    'Not connected to the main network: 1 piece: G5',
    'Not connected to the main network: 1 piece: G6',
    'Not connected to the main network: 1 piece: V1',
    'Unusual usage flag: V1: usage flag 7',
    'End name used more than once: A3: 2 pieces',
    'End name used more than once: G8: 2 pieces',
    'Exit doesn’t end at a taxiway end: Exit 26 A1',
    'Exits not in order of distance: Exit 08 A3 is 200 m before A4, but comes after it in the file.',
    'Same point twice in a row: V1, point 3',
    'Screen shows something unknown: EDZZ_GND.asr, line 43: Regions “EDZZ Pond”',
  ]);
  await page.getByRole('button', { name: 'Fix all 3' }).click();
  await page.getByText('3 fixed. One undo takes them all back.').waitFor();
  await page.getByText('Same point twice in a row').click();
  for (const label of ['Delete it', 'Change to RIGHT', 'Split B here', 'Reverse the piece', 'Delete the second', 'Remove one']) await page.getByRole('button', { name: label }).click();
  assert.equal(await page.locator('.fix').count(), 0);
  await save(page);
  assert.equal(await now(page, ESE), withSlips(RIGHT, ONLY_TOLD));
  assert.deepEqual(errors, []);
  await page.context().close();
});

test('a mistake leads to its place, or the page says that it has none', async () => {
  const { page } = await openedWithSlips();
  const finding = (text: string) => page.locator('.finding', { hasText: text });
  const selected = async (name: string, place: LatLon) => {
    await settle(page);
    const [x, y] = await pixel(page, place);
    const box = (await page.locator('.map').boundingBox())!;
    assert.ok(Math.hypot(x - box.x - box.width / 2, y - box.y - box.height / 2) < 150, `${name} is in the middle`);
    await page.getByRole('tab', { name: 'Edit' }).click();
    await page.getByRole('heading', { name }).waitFor();
    await page.getByRole('tab', { name: 'Checks' }).click();
  };
  await finding('G3 is the end of B/G3').click();
  await selected('B/G3 (G3)', at('N055.11.57.297', 'E005.25.10.872'));
  await finding('EDZZ Patch').click();
  await selected('EDZZ Patch', at('N055.12.10.000', 'E005.24.10.000'));
  await finding('“zzAprn”').click();
  await selected('EDZZ Apron', at('N055.11.57.000', 'E005.25.21.000'));
  await finding('[RUNWAY]').click();
  await page.getByText('Line 29 of EDZZ.sct has no place on the map.').waitFor();
  await page.context().close();
});
