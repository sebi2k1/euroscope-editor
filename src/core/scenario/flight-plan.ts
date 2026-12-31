import type { Airways } from '../sector/places.ts';

/** The route of a flight plan: names of points, and between them airways or DCT. */

export const wordsOf = (route: string): string[] => route.split(/\s+/).filter((word) => word !== '');

/** A word without speed, level and runway: `ABCDE/N0450F350` gives "ABCDE". */
export const bare = (word: string): string => word.replace(/\/.*$/, '');

export const namesIn = (route: string): string[] => wordsOf(route).map(bare);

/** All points of a route, also those that an airway leads over. Names that nothing is known about, such as those of STARs, are left out. */
export function expand(route: string, isPoint: (name: string) => boolean, airways: Airways): string[] {
  const names = namesIn(route);
  const points: string[] = [];
  names.forEach((name, i) => {
    const from = points.at(-1);
    const passed = from !== undefined && i + 1 < names.length ? pointsBetween(airways, name, from, names[i + 1]) : null;
    if (passed) points.push(...passed);
    else if (name !== from && isPoint(name)) points.push(name);
  });
  return points;
}

/** What an airway passes on the way from one of its points to another, or null if it doesn't lead there. */
function pointsBetween(airways: Airways, airway: string, from: string, to: string): string[] | null {
  // To a point and straight back is no airway.
  if (from === to) return null;
  const cameFrom = spreadFrom(from, to, (point) => airways(airway, point));
  if (!cameFrom.has(to)) return null;
  const passed: string[] = [];
  for (let point = cameFrom.get(to)!; point !== from; point = cameFrom.get(point)!) passed.unshift(point);
  return passed;
}

/** Goes from point to point in all directions until it gets to `to`, and says for each point which one was before it. */
function spreadFrom(from: string, to: string, nextTo: (point: string) => readonly string[]): Map<string, string> {
  const cameFrom = new Map([[from, '']]);
  // The map grows while it is walked through, the nearest points first.
  for (const point of cameFrom.keys()) {
    if (cameFrom.has(to)) break;
    for (const next of nextTo(point)) if (!cameFrom.has(next)) cameFrom.set(next, point);
  }
  return cameFrom;
}
