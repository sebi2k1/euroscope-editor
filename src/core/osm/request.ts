import { areaAround, type Area } from '../geo/area.ts';
import { distance, type LatLon } from '../geo/coords.ts';

/**
 * The only address that the page may ask for something. This server is for everyone's use, unlike the main one of
 * Overpass, which is meant for people who work on the map itself.
 */
export const OVERPASS = 'https://overpass.private.coffee/api/interpreter';

/** The address of the airport data of an area. */
export function overpassUrl({ south, west, north, east }: Area): string {
  const box = [south, west, north, east].map((degrees) => degrees.toFixed(3)).join();
  const query = `[out:xml][timeout:60][bbox:${box}];(nwr["aeroway"];way["area:aeroway"];way["building"];relation["building"];);(._;>;);out;`;
  return `${OVERPASS}?data=${encodeURIComponent(query)}`;
}

type AirportLines = LatLon & { pieces: readonly { pts: readonly LatLon[] }[]; runways: readonly { ends: readonly LatLon[] }[] };

/** Metres from the middle of an airport to its furthest corner. What is further away belongs to another one. */
const LARGEST = 9000;
/** Pieces that a network has at least, unless someone has just begun with it. */
const WHOLE_NETWORK = 50;

/** The area to ask for: around the network and the runways. The less is known of an airport, the more room it gets. */
export function areaOf(airport: AirportLines): Area {
  const known = [...airport.pieces.flatMap((p) => p.pts), ...airport.runways.flatMap((r) => r.ends)].filter((p) => distance(p, airport) < LARGEST);
  if (known.length === 0) return areaAround([airport], 2500);
  return areaAround(known, airport.pieces.length < WHOLE_NETWORK ? 1500 : 500);
}
