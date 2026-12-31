import { areaAround, isIn } from '../geo/area.ts';
import type { LatLon } from '../geo/coords.ts';

/**
 * Maps that plugins draw: `GRpluginMaps.txt` of Ground Radar and `TopSkyMaps.txt` of TopSky. They are for viewing only,
 * because packages often generate these files, so that edits would be lost at the next build.
 */

export interface MapStyle {
  line: string;
  fill: string;
  width: number;
  dash: readonly number[];
}

export interface Limits {
  /** Pixels per nautical mile. Positive: hidden when zoomed out further. Negative: hidden when closer. */
  zoom: readonly number[];
  /** Names a screen can filter by, see `passesFilter`. Null: on every screen. */
  asr: readonly string[] | null;
}

export type MapShape = Limits & { style: MapStyle } & (
    /** `filled` says how much of it, from 0 to 1. */
    | { t: 'area'; pts: LatLon[]; filled: number; outlined: boolean; closed: boolean; hatch: string }
    /** Something of the sector file, for example `REGIONS` and a region name. `mono` ignores its colours. */
    | { t: 'sector'; section: string; name: string | undefined; mono: boolean }
    | { t: 'text'; at: LatLon; text: string; align: string; dx: number; dy: number; size: number }
    | { t: 'symbol'; at: LatLon; symbol: string }
  );

export interface PluginMap {
  name: string;
  folder: string;
  airports: string[];
  layer: number;
  /** Displays it is for: G ground mode, T tower mode, 2 traffic situation windows, A approach window. */
  displays: string;
  /** Conditions of its ACTIVE lines. Without any, the user switches the map on by hand. */
  active: string[];
  /** Not in the plugin's own list of maps. It is drawn nevertheless when it is active. */
  hidden: boolean;
  shapes: MapShape[];
}

/**
 * Strokes of a symbol in pixels around its centre, y pointing down: move, line, polygon, filled rectangle, and arc.
 * An arc has its centre, two radii, start and end in degrees, and 1 if it is filled.
 */
export type MapSymbol = { d: 'M' | 'L' | 'P' | 'F' | 'A'; v: number[] }[];

export interface PluginMaps {
  maps: PluginMap[];
  symbols: Map<string, MapSymbol>;
  /** Kinds of lines that are in the file but not drawn here, and how often they occur. */
  skipped: Map<string, number>;
}

/**
 * Whether a screen draws a part of a map that has a FILTER_ASR line. `show` and `hide` are the screen's
 * `ShowMapData` and `HideMapData` lists. The guide doesn't say what happens without either; then it's drawn.
 */
export function passesFilter(names: readonly string[] | null, show: string | undefined, hide: string | undefined): boolean {
  if (!names) return true;
  const isListed = (list: string) => list.split(',').some((name) => names.includes(name.trim()));
  return (show === undefined || isListed(show)) && (hide === undefined || !isListed(hide));
}

/** Whether a map has something around a place. Lines count by the box around them, and parts of the sector file always do. */
export const isMapNear = (map: PluginMap, at: LatLon, metres: number): boolean =>
  map.shapes.some((shape) => shape.t === 'sector' || isIn(areaAround(shape.t === 'area' ? shape.pts : [shape.at], metres), at));
