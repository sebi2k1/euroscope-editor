import { between, distance, type LatLon } from '../geo/coords.ts';
import type { Piece } from './ese.ts';
import { buildNetwork, type Network } from './network.ts';
import type { NamedPoint, Runway } from './sct.ts';

export class Airport implements LatLon {
  readonly code: string;
  readonly lat: number;
  readonly lon: number;
  readonly pieces: Piece[];
  readonly runways: Runway[];
  #network: Network | undefined;

  constructor(code: string, at: LatLon, pieces: Piece[], runways: Runway[]) {
    this.code = code;
    this.lat = at.lat;
    this.lon = at.lon;
    this.pieces = pieces;
    this.runways = runways;
  }

  get network(): Network {
    return (this.#network ??= buildNetwork(this.pieces));
  }
}

/** A piece belongs to the nearest airport, but only up to this distance. */
const AIRPORT_METRES = 12_000;
/** This near, no other airport comes into question. */
const SURELY_METRES = 3_000;
/** Pieces and runways up to this distance belong together. */
const TOGETHER_METRES = 6_000;

/** A place that pieces are gathered at. */
interface Site {
  code: string;
  at: LatLon;
  pieces: Piece[];
}

/**
 * Splits the ground network by airport. The .ese doesn't say which airport a piece is for, so this goes by distance to
 * the airports of the .sct. Without an .sct, pieces that lie together form a group.
 */
export function airportsOf(pieces: readonly Piece[], points: readonly NamedPoint[], runways: readonly Runway[]): Airport[] {
  const sites = sitesOf(points, runways);
  const groups = shareOut(pieces, sites);
  const codes = new Set(runways.map((r) => r.airport));
  const used = sites.filter((s) => s.pieces.length > 0 || codes.has(s.code));
  const runwaysOf = ({ code, at }: Site) => runways.filter((r) => r.airport === code || isWithin(r.ends[0], at, TOGETHER_METRES));
  return [...used, ...groups].map((site) => new Airport(site.code, site.at, site.pieces, runwaysOf(site)));
}

/** The latitude alone tells most places apart, which is much faster. */
const isWithin = (a: LatLon, b: LatLon, metres: number): boolean => Math.abs(a.lat - b.lat) * 110_000 < metres && distance(a, b) < metres;

function sitesOf(points: readonly NamedPoint[], runways: readonly Runway[]): Site[] {
  const places = new Map<string, LatLon>();
  for (const p of points) if (!places.has(p.name)) places.set(p.name, p);
  // Some files list runways for an airport that has no [AIRPORT] line.
  for (const { airport, ends } of runways) if (/^[A-Z]{4}$/.test(airport) && !places.has(airport)) places.set(airport, between(...ends, 0.5));
  return [...places].map(([code, at]) => ({ code, at, pieces: [] }));
}

/** Gives every piece to its site. Those that are at none form groups, which are returned. */
function shareOut(pieces: readonly Piece[], sites: readonly Site[]): Site[] {
  const groups: Site[] = [];
  let last: Site | undefined;
  // A piece without points counts as being where the one before it is.
  let at: LatLon | undefined = pieces.find((p) => p.pts.length > 0)?.pts[0] ?? sites[0]?.at;
  for (const piece of pieces) {
    at = piece.pts[0] ?? at;
    if (!at) continue;
    // Pieces of one airport follow each other, so the last answer is nearly always right.
    if (!last || !isWithin(last.at, at, SURELY_METRES)) last = nearestSite(sites, at) ?? groupAt(groups, at);
    last.pieces.push(piece);
  }
  return groups;
}

function nearestSite(sites: readonly Site[], p: LatLon): Site | undefined {
  const near = sites.filter((s) => isWithin(s.at, p, AIRPORT_METRES));
  return near.sort((a, b) => distance(a.at, p) - distance(b.at, p))[0];
}

function groupAt(groups: Site[], { lat, lon }: LatLon): Site {
  const known = groups.find((g) => isWithin(g.at, { lat, lon }, TOGETHER_METRES));
  if (known) return known;
  const group = { code: `Network ${groups.length + 1}`, at: { lat, lon }, pieces: [] };
  groups.push(group);
  return group;
}
