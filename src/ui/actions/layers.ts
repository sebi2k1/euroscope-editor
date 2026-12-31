import type { PluginMap } from '../../core/plugins/maps.ts';
import type { Layer } from '../../core/screens/layers.ts';
import { app } from '../app.ts';
import type { PluginLayer } from '../state/plugin.ts';

export function switchLayers(layers: readonly Layer[], on: boolean): void {
  const keys = layers.map((layer) => layer.key);
  if (on) app.layers.show(keys);
  else app.layers.hide(keys);
  app.changed();
}

export function switchMaps(plugin: PluginLayer, maps: readonly PluginMap[], on: boolean): void {
  plugin.switch(maps, on);
  app.changed();
}

/** Turns the ground network, the names or the list of all layers on or off. */
export function flip(what: 'network' | 'names' | 'everywhere'): void {
  app.layers[what] = !app.layers[what];
  app.changed();
}
