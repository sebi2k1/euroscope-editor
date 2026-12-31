import type { LatLon } from '../../core/geo/coords.ts';
import type { Scenario } from '../../core/scenario/scenario.ts';
import type { Taxi } from '../../core/sector/ese.ts';
import { directionsOf } from '../../core/sector/runways.ts';
import { app } from '../app.ts';
import { kept } from './kept.ts';

/** The airport of the chosen scenario, as far as its traffic needs it. */

export const elevation = (): number => app.scenarios.traffic!.altitude?.feet ?? 0;
export const taxis = (): readonly Taxi[] => app.scenarios.homeAirport?.network.taxis ?? [];
export const isPoint = (name: string): boolean => app.tables.place(name) !== undefined;

export function centre(): LatLon {
  const { ils, planes } = app.scenarios.traffic!;
  return app.scenarios.homeAirport ?? ils[0] ?? planes[0] ?? app.view.toLatLon(app.view.width / 2, app.view.height / 2);
}

/** Runways in the order in which the scenario uses them. */
export const runwaysInUse = (): string[] => app.scenarios.traffic!.ils.map((i) => i.runway);

/** Both directions of the runways here. */
export const directionsHere = () => kept('directions', () => directionsOf(app.scenarios.homeAirport?.runways ?? []));

/** The scenario as if all runways were in its setup. A new arrival brings its own along, and checks tell what else is missing. */
export const withRunways = (): Scenario =>
  kept('with runways', () => {
    const s = app.scenarios.traffic!;
    const more = directionsHere().filter((d) => !s.ils.some((i) => i.runway === d.runway));
    return { ...s, ils: [...s.ils, ...more.map(({ runway, from, to }) => ({ line: -1, runway, lat: from.lat, lon: from.lon, far: to }))] };
  });

/** Whether something is the name of a runway here, and not that of a point. */
export const isRunway = (name: string): boolean => direction(name) !== undefined;

export function direction(runway: string): { from: LatLon; to: LatLon } | undefined {
  const ils = withRunways().ils.find((i) => i.runway === runway);
  return ils?.far ? { from: ils, to: ils.far } : undefined;
}
