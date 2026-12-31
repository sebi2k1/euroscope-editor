import { distance, type LatLon } from '../geo/coords.ts';

/** Finds a point by its name. Names repeat across countries, so of several the one nearest to `near` counts. */
export type Places = (name: string, near?: LatLon) => LatLon | undefined;

/** The points next to one on an airway. */
export type Airways = (airway: string, point: string) => readonly string[];

export function nearestOf<T extends LatLon>(found: readonly T[], near: LatLon | undefined): T | undefined {
  if (!near || found.length < 2) return found[0];
  return found.reduce((a, b) => (distance(b, near) < distance(a, near) ? b : a));
}
