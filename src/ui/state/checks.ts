import type { Finding } from '../../core/findings.ts';
import { checkScenario, type Surroundings } from '../../core/scenario/checks.ts';
import { checkScreen } from '../../core/screens/checks.ts';
import { checkGround } from '../../core/sector/ground-checks.ts';
import { checkLines, checkMap } from '../../core/sector/map-checks.ts';
import type { Airports } from './airports.ts';
import { Cache, revisionOf } from './cache.ts';
import type { Files, OpenFile } from './files.ts';
import type { Layers } from './layers.ts';
import type { Scenarios } from './scenarios.ts';
import type { Screens } from './screens.ts';
import type { Tables } from './tables.ts';

/** What the checks find in the scenario, or else in the ground, the map and the screen. */
export class Checks {
  readonly #files: Files;
  readonly #airports: Airports;
  readonly #screens: Screens;
  readonly #layers: Layers;
  readonly #scenarios: Scenarios;
  readonly #tables: Tables;
  readonly #cache = new Cache();

  constructor(files: Files, airports: Airports, screens: Screens, layers: Layers, scenarios: Scenarios, tables: Tables) {
    this.#files = files;
    this.#airports = airports;
    this.#screens = screens;
    this.#layers = layers;
    this.#scenarios = scenarios;
    this.#tables = tables;
  }

  get findings(): Finding[] {
    const { current } = this.#scenarios;
    return current ? this.#ofScenario(current) : [...this.#ofGround, ...this.#ofFiles, ...this.#ofScreen];
  }

  get #ofGround(): Finding[] {
    const { ese } = this.#files;
    const { here } = this.#airports;
    return ese && here ? this.#cache.get('ground', [here], () => checkGround(ese.doc, here.network, here.runways)) : [];
  }

  get #ofFiles(): Finding[] {
    const { ese, sct } = this.#files;
    return this.#cache.get('files', [revisionOf(ese), revisionOf(sct)], () => [...(ese ? checkLines(ese.doc, ese.model.bad) : []), ...(sct ? checkMap(sct.model) : [])]);
  }

  get #ofScreen(): Finding[] {
    const { ese, sct } = this.#files;
    const { current, content } = this.#screens;
    if (!ese || !sct || !current || !content?.drawsSector) return [];
    return this.#cache.get('screen', [content, this.#layers.all], () => checkScreen(current.name, current.doc, content, this.#layers.all));
  }

  #ofScenario(file: OpenFile): Finding[] {
    const traffic = this.#scenarios.contentOf(file);
    const { ese, sct } = this.#files;
    const { nav } = this.#tables;
    const surroundings = this.#surroundings;
    const basis = [traffic, revisionOf(ese), revisionOf(sct), nav, surroundings === null];
    return this.#cache.get('scenario', basis, () => [...checkLines(file.doc, traffic.bad), ...checkScenario(file.doc, traffic, surroundings)]);
  }

  /** What the sector file has around the scenario, once all of it is there. */
  get #surroundings(): Surroundings | null {
    if (this.#scenarios.missingLayout !== null || this.#tables.isReading) return null;
    const { sids, stars } = this.#scenarios.procedures;
    const { runways = [], pieces = [] } = this.#scenarios.homeAirport ?? {};
    return { places: this.#tables.place, procedures: [...sids, ...stars], positions: this.#files.ese?.model.positions ?? [], runways, pieces };
  }
}
