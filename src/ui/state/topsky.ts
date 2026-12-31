import { isMapNear, passesFilter, type PluginMap, type PluginMaps } from '../../core/plugins/maps.ts';
import { parsePluginMaps } from '../../core/plugins/read-maps.ts';
import type { Airports } from './airports.ts';
import { Cache, revisionOf } from './cache.ts';
import type { Files } from './files.ts';
import type { Look } from './look.ts';
import { byLayer, isAlwaysActive, type PluginLayer, type ShownMaps } from './plugin.ts';
import type { Screens } from './screens.ts';
import { TopSkyFolders } from './topsky-folders.ts';

/** Control zones and approaches are larger than an airport. */
const AROUND_METRES = 20_000;

/** The maps that the plugin TopSky draws, such as control zones and extended centrelines. They are only read when they are needed. */
export class TopSky implements PluginLayer {
  readonly folders: TopSkyFolders;
  /** What the person switched, by the keys of the maps. It holds on every screen. */
  #switched: ReadonlyMap<string, boolean> = new Map();
  readonly #files: Files;
  readonly #airports: Airports;
  readonly #screens: Screens;
  readonly #cache = new Cache();

  constructor(files: Files, airports: Airports, screens: Screens, look: Look, changed: () => void) {
    this.folders = new TopSkyFolders(look, changed);
    this.#files = files;
    this.#airports = airports;
    this.#screens = screens;
  }

  get maps(): PluginMaps | null {
    const { content } = this.folders;
    const { sct } = this.#files;
    if (!content) return null;
    return this.#cache.get('maps', [content, revisionOf(sct, 'INFO', 'FIXES', 'VOR', 'NDB', 'AIRPORT', 'RUNWAY')], () =>
      parsePluginMaps(content.maps, sct?.model.pointOrThreshold, { ...content.given, variation: sct?.model.variation }),
    );
  }

  /** Names each map in the same way for every profile. A file can use a name for many maps, so these are numbered. */
  get #keys(): ReadonlyMap<PluginMap, string> {
    const all = this.maps?.maps ?? [];
    return this.#cache.get('keys', [this.maps], () => {
      const count = new Map<string, number>();
      return new Map(
        all.map((map) => {
          const name = `${map.folder}\\${map.name}`;
          count.set(name, (count.get(name) ?? 0) + 1);
          return [map, `${name}\\${count.get(name)}`];
        }),
      );
    });
  }

  #switchedTo(map: PluginMap): boolean | undefined {
    return this.#switched.get(this.#keys.get(map)!);
  }

  switch(maps: readonly PluginMap[], on: boolean): void {
    this.#switched = new Map([...this.#switched, ...maps.map((map) => [this.#keys.get(map)!, on] as const)]);
  }

  get #near(): ReadonlySet<PluginMap> {
    const { here } = this.#airports;
    return this.#cache.get('near', [this.maps, here], () => new Set(this.maps?.maps.filter((m) => here && isMapNear(m, here, AROUND_METRES))));
  }

  listed(everywhere: boolean): PluginMap[] {
    return this.maps?.maps.filter((m) => !m.hidden && (everywhere || this.#near.has(m) || this.#switchedTo(m) !== undefined)) ?? [];
  }

  get shown(): ShownMaps {
    const { maps } = this;
    const screen = this.#screens.content;
    return this.#cache.get('shown', [maps, screen, this.#switched], () => {
      const settings = screen?.topsky ?? new Map<string, string>();
      const [show, hide] = [settings.get('ShowMapData'), settings.get('HideMapData')];
      const draws = screen !== null && settings.get('NoDraw')?.trim() !== '1';
      const isOn = (map: PluginMap) => this.#switchedTo(map) ?? (draws && isAlwaysActive(map));
      const partsOf = (map: PluginMap) => {
        const parts = map.shapes.filter((s) => passesFilter(s.asr, show, hide));
        // What someone asks for shows, even if the screen has none of it.
        return parts.length === 0 && this.#switchedTo(map) ? map.shapes : parts;
      };
      const on = (maps?.maps ?? []).filter(isOn).map((map) => [map, partsOf(map)] as const);
      return byLayer(on.filter(([map, parts]) => parts.length > 0 || this.#switchedTo(map)));
    });
  }
}
