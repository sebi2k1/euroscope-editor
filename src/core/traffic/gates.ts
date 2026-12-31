import type { LatLon } from '../geo/coords.ts';
import { milesBetween } from '../geo/great-circle.ts';
import { preferred } from '../lists.ts';
import type { Places } from '../sector/places.ts';
import type { Procedure } from '../sector/procedures.ts';
import type { Fix, NavData } from './navdata.ts';

/** The end of a SID or the start of a STAR, where a flight leaves or enters the area around the airport. */
export interface Gate {
  procedure: Procedure;
  fix: Fix;
  /** From the airport to here. */
  miles: number;
}

export interface TerminalArea extends LatLon {
  /** Its SIDs or STARs. */
  procedures: readonly Procedure[];
  places: Places;
  nav: NavData;
}

interface Flight {
  type: string;
  airport: LatLon;
}

/** Every flight with the SID or STAR that makes its way the shortest. If one is wished, only the flights that it suits are left. */
export function overGates<T extends Flight>(flights: readonly T[], wished: Procedure | undefined, area: TerminalArea): (T & { gate?: Gate })[] {
  const usual = usualOnes(area.procedures).flatMap((procedure) => gateOf(procedure, area) ?? []);
  const best = flights.map((f) => ({ ...f, gate: shortest(usual.filter((gate) => mayUse(f.type, gate)), f.airport) }));
  if (!wished) return best;
  const gate = gateOf(wished, area);
  return gate ? suitedTo(gate, best) : [...flights];
}

/** The SIDs or STARs for usual flights share a letter, such as OSTRA1W and NORDA2W, and no other letter is as common. */
const usualOnes = (procedures: readonly Procedure[]): Procedure[] =>
  [...Map.groupBy(procedures, ({ name }) => /\d([A-Z])/.exec(name)?.[1]).values()].reduce<Procedure[]>((most, some) => (some.length > most.length ? some : most), []);

/** Undefined if its place isn't known. */
function gateOf(procedure: Procedure, area: TerminalArea): Gate | undefined {
  const airport = { lat: area.lat, lon: area.lon };
  const fix = fixOf(procedure.kind === 'SID' ? procedure.points.at(-1)! : procedure.points[0], airport, area);
  return fix && { procedure, fix, miles: milesBetween(airport, fix) };
}

/** Two places with one name are the same point if they are this close. Others are on another continent. */
const SAME_POINT_MILES = 1;

/** The sector file can have a point some metres away from where the airways have it. */
function fixOf(name: string, airport: LatLon, { places, nav }: TerminalArea): Fix | undefined {
  const place = places(name, airport);
  const onAirways = nav.onAirways(name, airport);
  if (place && onAirways && milesBetween(place, onAirways) < SAME_POINT_MILES) return onAirways;
  return place && { name, lat: place.lat, lon: place.lon };
}

const milesOver = (gate: Gate, to: LatLon): number => gate.miles + milesBetween(gate.fix, to);

const shortest = (gates: readonly Gate[], to: LatLon): Gate | undefined =>
  gates.reduce<Gate | undefined>((best, gate) => (best && milesOver(best, to) <= milesOver(gate, to) ? best : gate), undefined);

/** A flight still takes a SID or STAR that is this much longer than the shortest one. */
const DETOUR_MILES = 3;

function suitedTo<T extends Flight & { gate?: Gate }>(gate: Gate, flights: readonly T[]): T[] {
  const able = preferred(flights, (f) => mayUse(f.type, gate));
  const detourOf = (f: T) => milesOver(gate, f.airport) - (f.gate ? milesOver(f.gate, f.airport) : 0);
  const least = Math.min(...able.map(detourOf));
  return able.filter((f) => detourOf(f) <= least + DETOUR_MILES).map((f) => ({ ...f, gate }));
}

/**
 * By their last point, after the public settings of the vSID plugin. Those for nobody are only given on request or to
 * aircraft without area navigation. https://github.com/Gameagle/vSID/tree/main/config
 */
const RESERVED: Record<string, 'propellers' | 'jets' | 'nobody'> = {
  EVIVA: 'propellers',
  OBAXA: 'propellers',
  VAVOR: 'jets',
  MIQ: 'nobody',
  TULSI: 'nobody',
  ERL: 'nobody',
  NUB: 'nobody',
  EDDP: 'nobody',
};
const PROPELLERS = new Set(['AT43', 'AT45', 'AT72', 'AT75', 'AT76', 'B190', 'D328', 'DH8A', 'DH8B', 'DH8C', 'DH8D', 'E120', 'F50', 'JS32', 'SB20', 'SF34']);

function mayUse(type: string, { fix }: Gate): boolean {
  const users = RESERVED[fix.name];
  return users === undefined || users === (PROPELLERS.has(type) ? 'propellers' : 'jets');
}
