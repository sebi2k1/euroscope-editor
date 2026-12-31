import { metresPerDegree, type LatLon } from '../geo/coords.ts';
import { MILE } from '../geo/units.ts';

const RADIANS = Math.PI / 180;
/** From this far before its place on the centre line, an aircraft flies straight to the final. */
const AHEAD = 0.8 * MILE;

/** The way to the final of a runway. */
export interface Final {
  heading: number;
  /** Metres before the threshold, and next to the centre line. */
  along: number;
  beside: number;
}

/** How to steer to the final: 30° towards it where there is room for that, or else as steep as it takes. */
export function towardsFinal(at: LatLon, runway: LatLon, course: number): Final {
  const scale = metresPerDegree(runway.lat);
  const [ux, uy] = [Math.sin(course * RADIANS), Math.cos(course * RADIANS)];
  const [x, y] = [(at.lon - runway.lon) * scale.lon, (at.lat - runway.lat) * scale.lat];
  const [along, beside] = [-(x * ux + y * uy), Math.abs(x * uy - y * ux)];
  const aim = aimOnFinal(along, beside);
  return { heading: (Math.atan2(-ux * aim - x, -uy * aim - y) / RADIANS + 360) % 360, along, beside };
}

/** The place on the centre line to fly to, in metres before the threshold. */
function aimOnFinal(along: number, beside: number): number {
  if (beside <= AHEAD * Math.tan(30 * RADIANS)) return along - AHEAD;
  const meets = [30, 45, 60, 89].map((angle) => along - beside / Math.tan(angle * RADIANS));
  return meets.find((metres) => metres > 1.5 * MILE) ?? (beside < along / 2 ? 0 : 3 * MILE);
}
