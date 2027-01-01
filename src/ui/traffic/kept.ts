import { app } from '../app.ts';
import { Cache, revisionOf } from '../state/cache.ts';

const cache = new Cache();

/** Keeps a result until the scenario, the sector file or a table of the package is another one. */
export function kept<T>(name: string, make: () => T): T {
  const basis = [revisionOf(app.scenarios.current), revisionOf(app.files.sct), revisionOf(app.files.ese), app.scenarios.home, app.tables.nav, app.tables.stands];
  const values = cache.get('values', basis, () => new Map<string, unknown>());
  if (!values.has(name)) values.set(name, make());
  return values.get(name) as T;
}
