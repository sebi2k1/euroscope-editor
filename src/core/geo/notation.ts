import { isOnEarth, type LatLon } from './coords.ts';

/** Coordinates as EuroScope writes them. */

export type Axis = keyof LatLon;

const DMS = /^([NSEW])(\d{1,3})\.(\d{1,2})\.(\d{1,2})(?:\.(\d+))?$/i;
const DECIMAL = /^([NSEW]|[-+])?(\d{1,3}(?:\.\d+)?)$/i;

const DIRECTIONS: Record<Axis, Record<string, number>> = {
  lat: { '': 1, '+': 1, '-': -1, N: 1, S: -1 },
  lon: { '': 1, '+': 1, '-': -1, E: 1, W: -1 },
};

/**
 * Reads `N051.28.27.094`, `N013.32861` or `51.474` as degrees. Returns null if it isn't a coordinate for this axis.
 * Sector files use values such as S999.00.00.000 for "draw nothing here", so the result can lie outside of the globe:
 * see `isOnEarth`. Real files also hold values such as N053.30.70.000, which add up without trouble: see `isOverflowing`.
 */
export function parseCoord(token: string, axis: Axis): number | null {
  const dms = DMS.exec(token);
  const [, sign = '', degrees] = dms ?? DECIMAL.exec(token) ?? [];
  const direction = DIRECTIONS[axis][sign.toUpperCase()];
  if (degrees === undefined || direction === undefined) return null;
  return direction * (dms ? Number(degrees) + Number(dms[3]) / 60 + secondsOf(dms) / 3600 : Number(degrees));
}

const secondsOf = ([, , , , whole, fraction = '0']: readonly string[]): number => Number(`${whole}.${fraction}`);

/** True for minutes or seconds above 60, a sign that decimal minutes were written as seconds. */
export function isOverflowing(token: string): boolean {
  const dms = DMS.exec(token);
  return dms !== null && (Number(dms[3]) >= 60 || secondsOf(dms) > 60);
}

/** Writes a coordinate in the notation of `like`, or as `N055.01.00.000` without one. */
export function formatCoord(degrees: number, axis: Axis, like = ''): string {
  return DECIMAL.test(like) ? formatDecimal(degrees, axis, like) : formatDms(degrees, axis, like);
}

/** Seven decimals are about 1 cm, enough to land on the same place as degrees, minutes and seconds. */
const LEAST_DECIMALS = 7;

function formatDecimal(degrees: number, axis: Axis, like: string): string {
  const [, sign = '', number] = DECIMAL.exec(like)!;
  const [whole, fraction = ''] = number.split('.');
  const decimals = Math.max(LEAST_DECIMALS, fraction.length);
  const digits = Math.abs(degrees).toFixed(decimals);
  if (/[NSEW]/i.test(sign)) return letterOf(degrees, axis, like) + digits.padStart(whole.length + 1 + decimals, '0');
  return (degrees < 0 ? '-' : sign === '+' ? '+' : '') + digits;
}

function formatDms(degrees: number, axis: Axis, like: string): string {
  const [, , whole = '000', , , fraction = ''] = DMS.exec(like) ?? [];
  const decimals = Math.max(3, fraction.length);
  const unit = 10 ** decimals;
  const units = Math.round(Math.abs(degrees) * 3600 * unit);
  const seconds = Math.floor(units / unit);
  const [d, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  const parts = [padded(d, whole.length), padded(m, 2), padded(s, 2), padded(units % unit, decimals)];
  return letterOf(degrees, axis, like) + parts.join('.');
}

const padded = (n: number, width: number): string => String(n).padStart(width, '0');

function letterOf(degrees: number, axis: Axis, like: string): string {
  const letter = axis === 'lat' ? (degrees < 0 ? 'S' : 'N') : degrees < 0 ? 'W' : 'E';
  return /^[nsew]/.test(like) ? letter.toLowerCase() : letter;
}

export const formatPosition = ({ lat, lon }: LatLon): string => `${formatCoord(lat, 'lat')} ${formatCoord(lon, 'lon')}`;

/** Reads what a person types or pastes: any notation above, separated by a space, a comma or a colon. */
export function parsePosition(text: string): LatLon | null {
  const parts = text.trim().split(/[\s,:;]+/);
  if (parts.length !== 2) return null;
  const [lat, lon] = [parseCoord(parts[0], 'lat'), parseCoord(parts[1], 'lon')];
  return lat !== null && lon !== null && isOnEarth({ lat, lon }) ? { lat, lon } : null;
}
