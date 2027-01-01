import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFleet } from '../../src/core/plugins/aircraft.ts';
import { parseStands, standAt, type StandUse } from '../../src/core/plugins/stands.ts';
import { AIRLINES } from '../../src/core/traffic/airlines-data.ts';
import { airlineOf } from '../../src/core/traffic/airlines.ts';
import { fitOf } from '../../src/core/traffic/stand-users.ts';
import { limitText } from '../../src/ui/panels/traffic/limits.ts';
import { textOf } from '../helpers.ts';
import { named, read } from './data.ts';

/** Ground Radar's real lists of stands, and its tables of aircraft types. */

const all = (name: string) => ['testdata/', 'private/'].flatMap((folder) => named(name, folder));
const lists = all('grpluginstands.txt');
const tables = all('icao_aircraft.json');
const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const middleOf = ({ circle, corners }: StandUse) => circle?.centre ?? { lat: average(corners.map((c) => c.lat)), lon: average(corners.map((c) => c.lon)) };

test('stands are found at their own places, and what they ask for can be said', { skip: lists.length === 0 && 'no list of stands here, run `npm run testdata` first' }, (t) => {
  for (const path of lists) {
    const stands = parseStands(textOf(read(path)));
    const uses = stands.flatMap(({ name, uses }) => uses.map((use) => ({ name, use })));
    const found = uses.filter(({ name, use }) => standAt(stands, middleOf(use), use.heading?.degrees ?? 0, name)?.name === name);
    // A few have a broken line for their area, or a shape with its middle outside.
    assert.ok(found.length >= 0.995 * uses.length, `${path}: ${found.length} of ${uses.length}`);
    const texts = stands.flatMap((stand) => fitOf(stand, { callsign: 'DLH', type: 'A320', airport: 'EDDF' }, undefined).limits.map(limitText));
    for (const text of texts) assert.match(text, /^(?!.*(undefined|NaN)).+/);
  }
  t.diagnostic(`${lists.length} lists`);
});

test('the plugin knows the size and the use of all types that are proposed', { skip: tables.length === 0 && 'no table of types here, run `npm run testdata` first' }, () => {
  const airlines = [...AIRLINES.matchAll(/^(\w+) /gm)].map(([, code]) => airlineOf(code)!);
  for (const path of tables) {
    const { types } = parseFleet(new TextDecoder().decode(read(path)), '');
    for (const type of new Set(airlines.flatMap((airline) => [...airline.types, ...airline.longTypes]))) {
      const { Description, WTC, Wingspan, Length, Use } = types.get(type) ?? {};
      assert.ok(Description && WTC && Wingspan && Length && Use, `${path}: ${type}`);
    }
  }
});
