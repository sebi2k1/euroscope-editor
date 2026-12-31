import type { LatLon } from '../geo/coords.ts';
import { milesBetween } from '../geo/great-circle.ts';
import { preferred } from '../lists.ts';
import type { Places } from '../sector/places.ts';
import { weightOf } from '../simulation/wake.ts';
import { airlineOf, isLongFlight, isUsual, servicesAt, typesFor, USUAL_CALLSIGNS, type Airline, type Service } from './airlines.ts';
import { airportOf, type Airport } from './airports.ts';

/** A flight that there could be between an airport and another one. */
export interface Candidate extends Service {
  type: string;
}

/** What it is asked to be. All that is empty is free. */
export interface Wishes {
  /** A callsign, or only what it is to begin with. */
  callsign: string;
  type: string;
  /** The airport at the other end. */
  airport: string;
}

interface Here extends LatLon {
  code: string;
  places: Places;
}

/** All flights as wished. There are none if nothing is known about the traffic here, or about the wished airport. */
export function candidatesFor(wishes: Wishes, here: Here): Candidate[] {
  const services = toAirport(wishes.airport, byAirline(wishes.callsign, servicesAt(here.code), here), here);
  return ofType(wishes.type, services.flatMap((service) => withTypes(service, here)));
}

/** Those of the wished airline. One that doesn't come here could do any of the short flights. */
function byAirline(callsign: string, services: readonly Service[], here: Here): readonly Service[] {
  const named = services.filter(({ airline }) => airline.code.startsWith(callsign));
  if (named.length > 0) return named;
  const own = services.filter(({ airline }) => callsign.startsWith(airline.code));
  if (own.length > 0) return preferred(own, ({ airline }) => isUsual(callsign, airline));
  return services.filter((s) => !isFar(s.airport, here)).map((s) => ({ ...s, airline: airlineOf(callsign) ?? strangerLike(s.airline, callsign) }));
}

const strangerLike = (usual: Airline, callsign: string): Airline => ({ ...usual, code: /^[A-Z]{0,3}/.exec(callsign)![0], callsigns: USUAL_CALLSIGNS });

/** An airline that serves so many airports is at home here. The others only fly to where they are from. */
const HOME_AIRPORTS = 10;

/** Those to the wished airport. If nobody is known to fly there, it could be someone at home here who has other flights as long. */
function toAirport(code: string, services: readonly Service[], here: Here): readonly Service[] {
  const there = services.filter((s) => code === '' || s.airport.code === code);
  const airport = airportOf(code) ?? unlisted(code, here);
  if (there.length > 0 || !airport) return there;
  const served = Map.groupBy(services, (s) => s.airline);
  const isLikely = (s: Service) => served.get(s.airline)!.length >= HOME_AIRPORTS && isFar(s.airport, here) === isFar(airport, here);
  return preferred(services, isLikely).map((s) => ({ ...s, airport }));
}

const isFar = (airport: Airport, here: Here): boolean => isLongFlight(milesBetween(here, airport));

/** An airport that only the opened files know. */
function unlisted(code: string, here: Here): Airport | undefined {
  const place = code === '' ? undefined : here.places(code, here);
  return place && { code, city: '', lat: place.lat, lon: place.lon };
}

function withTypes(service: Service, here: Here): Candidate[] {
  const types = typesFor(service.airline, milesBetween(here, service.airport));
  return types.map((type) => ({ ...service, type, flightsPerDay: service.flightsPerDay / types.length }));
}

/** Those with the wished type. If nobody has it here, it belongs to someone who has others of its weight. */
function ofType(type: string, candidates: Candidate[]): Candidate[] {
  const some = candidates.filter((c) => type === '' || c.type === type);
  return some.length > 0 ? some : preferred(candidates, (c) => weightOf(c.type) === weightOf(type)).map((c) => ({ ...c, type }));
}
