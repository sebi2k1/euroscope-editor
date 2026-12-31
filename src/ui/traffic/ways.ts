import type { Plane } from '../../core/scenario/scenario.ts';
import { wayIn, type Way } from '../../core/scenario/way.ts';
import { arrivalRoutes, type ArrivalRoute } from '../../core/traffic/arrival-routes.ts';
import { app } from '../app.ts';
import { centre, directionsHere, isPoint, withRunways } from './airport.ts';
import { kept } from './kept.ts';
import { wholeRoute } from './planes.ts';

/** The ways in: those that arrivals of the scenario fly, the STARs, and a plain final. */

export const waysIn = (): ArrivalRoute[] =>
  kept('ways', () => {
    const { traffic, home, procedures } = app.scenarios;
    return arrivalRoutes(traffic!, { home, stars: procedures.stars, runways: directionsHere().map((d) => d.runway), isPoint });
  });

export const wayKey = (w: ArrivalRoute): string => `${w.star?.id ?? ''} ${w.route.map((r) => r.name).join(' ')}`;
export const wayOf = (w: ArrivalRoute): Way => kept(`way ${wayKey(w)}`, () => wayIn(w.route, withRunways(), app.tables.place, centre(), w.flights));

/** The way of one arrival, also the part that lies behind it. */
export const ownWay = (p: Plane): Way => kept(`own ${p.id}`, () => wayIn(wholeRoute(p).route, withRunways(), app.tables.place, centre(), [p]));
