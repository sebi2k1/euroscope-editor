/** Aircraft types and airlines, as the plugins know them. */

/** A type in `ICAO_Aircraft.json`, under the names that its facts have there. What isn't known is missing. */
export interface AircraftType {
  ICAO: string;
  /** Such as L2J for a landplane with two jets. */
  Description?: string;
  /** L, M, H or J. */
  WTC?: string;
  /** In metres, like the length and the height. */
  Wingspan?: number;
  Length?: number;
  Height?: number;
  /** In kilograms. */
  MTOW?: number;
  /** What it is for, in the letters of a USE line. */
  Use?: string;
}

export interface Fleet {
  types: ReadonlyMap<string, AircraftType>;
  /** What airlines fly for, in the same letters, or `Mil` or `Civ`. By the beginning of their callsigns, from `GRpluginOperatorInfo.txt`. */
  operators: ReadonlyMap<string, string>;
}

/** Both texts can be empty. Nothing is known about the types if theirs can't be read. */
export function parseFleet(types: string, operators: string): Fleet {
  const rows = operators.split(/\r?\n/).map((line) => line.split('\t').map((part) => part.trim()));
  return { types: new Map(typesIn(types).map((type) => [type.ICAO, type])), operators: new Map(rows.map(([callsign, use = '']) => [callsign, use])) };
}

function typesIn(json: string): AircraftType[] {
  try {
    const types: unknown = JSON.parse(json);
    return Array.isArray(types) ? types : [];
  } catch {
    return [];
  }
}
