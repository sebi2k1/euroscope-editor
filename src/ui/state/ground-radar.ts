import { passesFilter, type PluginMap, type PluginMaps } from '../../core/plugins/maps.ts';
import { parsePluginMaps } from '../../core/plugins/read-maps.ts';
import { findByPath } from '../../core/screens/profile.ts';
import { folderOf } from '../disk/found.ts';
import type { Airports } from './airports.ts';
import { Cache, revisionOf } from './cache.ts';
import type { Files, OpenFile } from './files.ts';
import type { Layers } from './layers.ts';
import type { Look } from './look.ts';
import { byLayer, isAlwaysActive, type PluginLayer, type ShownMaps } from './plugin.ts';
import type { Screens } from './screens.ts';

/** The maps that the plugin Ground Radar draws. */
export class GroundRadar implements PluginLayer {
  /** The maps that are on, by their place in the file. An edit of the .sct makes new objects of them. */
  #visible: ReadonlySet<number> = new Set();
  readonly #files: Files;
  readonly #airports: Airports;
  readonly #screens: Screens;
  readonly #layers: Layers;
  readonly #look: Look;
  readonly #cache = new Cache();

  constructor(files: Files, airports: Airports, screens: Screens, layers: Layers, look: Look) {
    this.#files = files;
    this.#airports = airports;
    this.#screens = screens;
    this.#layers = layers;
    this.#look = look;
  }

  /** The file that the profile names, or null if its profile has no such plugin. Undefined if there is a choice to make. */
  get own(): OpenFile | null | undefined {
    const { named } = this.#look;
    if (!named) return undefined;
    return named.groundRadar === '' ? null : findByPath(this.#files.allRadarMaps, folderOf, named.groundRadar);
  }

  useOwn(): void {
    const { allRadarMaps, radarMaps } = this.#files;
    const now = allRadarMaps.find((f) => f === radarMaps);
    this.#files.radarMaps = this.own !== undefined ? this.own : (now ?? allRadarMaps[0] ?? null);
  }

  get maps(): PluginMaps | null {
    const { radarMaps, sct } = this.#files;
    if (!radarMaps) return null;
    const basis = [revisionOf(radarMaps), revisionOf(sct, 'FIXES', 'VOR', 'NDB', 'AIRPORT', 'RUNWAY')];
    return this.#cache.get('maps', basis, () => parsePluginMaps(radarMaps.doc, sct?.model.pointOrThreshold));
  }

  get shown(): ShownMaps {
    const { maps } = this;
    const settings = this.#settings;
    return this.#cache.get('shown', [maps, settings, this.#visible], () => {
      const [show, hide] = [settings.get('ShowMapData'), settings.get('HideMapData')];
      const on = (maps?.maps ?? []).filter((_, i) => this.#visible.has(i));
      return byLayer(on.map((map) => [map, map.shapes.filter((s) => passesFilter(s.asr, show, hide))]));
    });
  }

  listed(everywhere: boolean): PluginMap[] {
    return this.maps?.maps.filter((m) => everywhere || this.#isHere(m) || this.shown.has(m)) ?? [];
  }

  switch(maps: readonly PluginMap[], on: boolean): void {
    const places = new Set(this.maps?.maps.flatMap((m, i) => (maps.includes(m) ? [i] : [])));
    this.#visible = on ? this.#visible.union(places) : this.#visible.difference(places);
  }

  /** What the current screen says about this plugin. */
  get #settings(): ReadonlyMap<string, string> {
    return this.#screens.content?.groundRadar ?? NO_SETTINGS;
  }

  /** Whether a map is for the display and the airports of the screen, or else for the chosen airport. */
  #isHere(map: PluginMap): boolean {
    const mode = this.#settings.has('TowerMode') ? 'TowerMode' : 'GroundMode';
    // The screen names its own airport. The .sct may not be open.
    const codes = (this.#settings.get(mode) || this.#airports.code || '').split(',').map((code) => code.trim());
    return map.displays.includes(mode[0]) && (map.airports.length === 0 || map.airports.some((code) => codes.includes(code)));
  }

  /** Switches on the maps that show without anyone asking for them, and no others. */
  showUsual(): void {
    const { current } = this.#screens;
    // Some packages have nothing of the ground in the .sct. Then these maps are the only picture there is.
    const isWanted = current ? this.#screens.isGroundRadar(current) : !this.#layers.hasGround;
    const usual = isWanted ? (this.maps?.maps.flatMap((m, i) => (this.#isHere(m) && isAlwaysActive(m) ? [i] : [])) ?? []) : [];
    this.#visible = new Set(usual);
  }
}

const NO_SETTINGS: ReadonlyMap<string, string> = new Map();
