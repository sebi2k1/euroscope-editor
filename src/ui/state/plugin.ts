import type { MapShape, PluginMap, PluginMaps } from '../../core/plugins/maps.ts';

/** Maps with the parts of them that the screen shows. */
export type ShownMaps = ReadonlyMap<PluginMap, readonly MapShape[]>;

/** The maps of a plugin, as the window with the layers and the map see them. */
export interface PluginLayer {
  readonly maps: PluginMaps | null;
  /** The maps that are on, the lowest layer first. */
  readonly shown: ShownMaps;
  /** Those to choose from: all, or the ones that have to do with the airport and the screen. */
  listed(everywhere: boolean): PluginMap[];
  switch(maps: readonly PluginMap[], on: boolean): void;
}

export const byLayer = (maps: Iterable<readonly [PluginMap, readonly MapShape[]]>): ShownMaps => new Map([...maps].sort(([a], [b]) => a.layer - b.layer));

/** Whether a map shows without anyone asking for it. */
export const isAlwaysActive = (map: PluginMap): boolean => map.active.some((condition) => condition.trim() === '1');
