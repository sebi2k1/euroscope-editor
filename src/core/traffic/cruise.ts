import type { LatLon } from '../geo/coords.ts';
import { firstCourse, milesBetween } from '../geo/great-circle.ts';
import { builtIn, performanceOf } from '../scenario/performance.ts';
import { weightOf } from '../simulation/wake.ts';

/** The highest usual flight level, and that of the types which are different. */
const TOP_LEVEL = 380;
const TOP_LEVELS: Record<string, number> = {
  AT46: 210, AT73: 210, AT76: 210, DH8B: 250, DH8D: 250, A306: 350, B744: 350, E170: 360, E75L: 360, E190: 370, E195: 370, CRJ9: 370, C510: 370,
  C25A: 410, C25B: 410, C56X: 410, C680: 410, C68A: 410, CL35: 410, CL60: 400, E50P: 390, E55P: 410, GLEX: 410, GLF6: 410,
};
/** In feet a minute. Nobody goes to a level that takes for ever. */
const LEAST_CLIMB = 300;
/** So heavy with fuel, nobody climbs that high at first. */
const FAR_MILES = 3000;
const FAR_LEVEL = 350;

/** A usual altitude for a flight, in feet. Short flights stay lower. Eastbound ones have an odd level, the others an even one. */
export function cruiseFor(type: string, from: LatLon, to: LatLon, random: () => number): number {
  const miles = milesBetween(from, to);
  const top = Math.min(topLevelOf(type), miles > FAR_MILES ? FAR_LEVEL : Infinity);
  const level = Math.floor(Math.min(top, 80 + 0.9 * miles) / 10) - (random() < 0.3 ? 2 : 0);
  const isOdd = firstCourse(from, to) < 180;
  return (level - ((level % 2 === 1) === isOdd ? 0 : 1)) * 1000;
}

/** The table of speeds says how high the slower types get. That of an A320 ends below its usual levels. */
function topLevelOf(type: string): number {
  const { rows } = performanceOf(type, [builtIn()], weightOf(type) === 'L');
  const climbing = rows.filter((row) => row.up >= LEAST_CLIMB);
  const last = climbing.at(-1)!.level;
  return TOP_LEVELS[type] ?? (last < 350 || climbing.length < rows.length ? last : TOP_LEVEL);
}
