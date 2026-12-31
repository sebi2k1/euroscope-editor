import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import type { LatLon } from '../../src/core/geo/coords.ts';
import type { Plane } from '../../src/core/scenario/scenario.ts';
import { example, latin1, openEse, openScenario, openSct, textOf } from '../helpers.ts';
import { ESE, FILES, now, opened, save, SCT, settle, type Session } from './browser.ts';

/** What the tests for scenarios share. */

export const SCENARIO = 'EDZZ/Scenarios/EDZZ_TWR_26.txt';
export const ALL = { ...FILES, [SCENARIO]: example('EDZZ_TWR_26.txt'), 'EDZZ/readme.txt': new TextEncoder().encode('Not a scenario.\r\n') };
export const before26 = openScenario(ALL[SCENARIO]);
export const plane = (callsign: string): Plane => before26.plane(callsign);
export const taxis = openEse(FILES[ESE]).model.pieces.filter((p) => p.kind === 'taxi');
export const sct = openSct(FILES[SCT]).model;
export const point = (name: string): LatLon => sct.place(name)!;

export const picker = (page: Page) => page.locator('.picker-field.scenario select');
export const row = (page: Page, callsign: string) => page.locator('.planes button', { has: page.getByText(callsign, { exact: true }) });

/** Opens the example with its scenario. */
export async function openTraffic(session: Session, files: Record<string, Uint8Array> = ALL): Promise<Page> {
  const { page } = await opened(session, files);
  await picker(page).selectOption(SCENARIO);
  await page.getByRole('heading', { name: 'EDZZ_TWR_26' }).waitFor();
  await settle(page);
  return page;
}

/** The example with some of its text replaced. */
export const changed = (...changes: [from: string, to: string][]) => {
  let text = textOf(ALL[SCENARIO]);
  for (const [from, to] of changes) {
    assert.equal(text.split(from).length, 2, `${from} is there once`);
    text = text.replace(from, to);
  }
  return { ...ALL, [SCENARIO]: latin1(text) };
};

/** Saves and gives the scenario as it is on disk now, with the lines that went and came. */
export async function saved(page: Page, before = ALL) {
  await save(page);
  const text = await now(page, SCENARIO);
  const [gone, come] = [textOf(before[SCENARIO]).split('\r\n'), text.split('\r\n')];
  for (const l of [...come]) if (gone.includes(l)) (gone.splice(gone.indexOf(l), 1), come.splice(come.indexOf(l), 1));
  const s = openScenario(text);
  return { s: s.now(), plane: s.plane, gone, come };
}
