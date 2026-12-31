import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findByPath } from '../src/core/screens/profile.ts';

test('the files of a profile are found whichever folder of the package was opened', () => {
  const paths = (prefix: string) => ['DAY/Symbology.txt', 'NIGHT/Symbology.txt'].map((p) => prefix + p);
  const cases: [string, string, string | undefined][] = [
    ['EDZZ/Settings/', '\\EDZZ\\Settings\\night\\symbology.txt', 'EDZZ/Settings/NIGHT/Symbology.txt'],
    // One folder further out, further in, and a full path from another computer.
    ['Package/EDZZ/Settings/', '\\EDZZ\\Settings\\NIGHT\\Symbology.txt', 'Package/EDZZ/Settings/NIGHT/Symbology.txt'],
    ['', '\\EDZZ\\Settings\\NIGHT\\Symbology.txt', 'NIGHT/Symbology.txt'],
    ['EDZZ/Settings/', 'D:\\ES\\EDZZ\\Settings\\DAY\\Symbology.txt', 'EDZZ/Settings/DAY/Symbology.txt'],
    ['EDZZ/Settings/', '\\EDZZ\\Settings\\DUSK\\Symbology.txt', undefined],
    ['EDZZ/Settings/', '', undefined],
  ];
  for (const [prefix, wanted, want] of cases) assert.equal(findByPath(paths(prefix), (p) => p, wanted), want, wanted);
});
