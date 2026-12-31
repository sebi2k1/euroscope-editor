import { distance, type LatLon } from '../../core/geo/coords.ts';
import type { Plane } from '../../core/scenario/scenario.ts';
import { exitOf } from '../../core/sector/procedures.ts';
import type { ArrivalRoute } from '../../core/traffic/arrival-routes.ts';
import { app } from '../app.ts';
import { player } from '../player.ts';
import { inbound, onGround, pathOf, roleOf, sidFor } from '../traffic/planes.ts';
import { cantPlay, shown, waysFlown } from '../traffic/playing.ts';
import { select } from '../traffic/selection.ts';
import { wayOf } from '../traffic/ways.ts';
import { isInView, zoomTo } from './view.ts';

/** A map of this many metres or less only shows the airport, and traffic comes from further out. */
const WIDE_METRES = 20_000;
const STAND_METRES = 700;

const placesOf = (p: Plane): LatLon[] => [p, ...pathOf(p).map((point) => point.at)];

/** Selects an aircraft and brings it into view: on the ground close up, in the air with its way to the runway. */
export function showPlane(p: Plane): void {
  select([p]);
  if (player.time !== null) return showNow([p]);
  const isParked = onGround(p);
  const points = isParked || roleOf(p) !== 'arrival' ? [p] : placesOf(p);
  if (!isInView(points) || (isParked && app.view.metresPerPixel() > 1.5)) zoomTo(points, isParked ? STAND_METRES : WIDE_METRES);
}

/** Brings aircraft into view where they are at the moment that is played, two of them with room for the miles in between. */
function showNow(planes: readonly Plane[]): void {
  const points = shown().filter((s) => planes.includes(s.plane)).map((s) => s.at);
  const apart = points.length === 2 ? distance(points[0], points[1]) : Infinity;
  if (!isInView(points) || apart < 80 * app.view.metresPerPixel()) zoomTo(points, Math.max(2000, Math.min(WIDE_METRES, 4 * apart)));
}

/** Plays the scenario or stops it there. */
export function play(): void {
  const reason = cantPlay();
  if (reason) return app.say(`${reason}.`, 'error');
  if (player.running) return player.stop();
  const isCloseUp = app.view.width * app.view.metresPerPixel() < WIDE_METRES;
  if (player.time === null && isCloseUp && !inbound().some((p) => isInView([p]))) zoomTo(waysFlown(), WIDE_METRES);
  player.start();
}

/** Stops the scenario at a moment that is about an aircraft and maybe the one ahead of it. */
export function showMoment(seconds: number, p: Plane, ahead?: Plane): void {
  player.stop();
  player.goTo(seconds);
  app.select({ kind: 'planes', ids: [p.id] }, false);
  showNow(ahead ? [p, ahead] : [p]);
}

/** Stops it when a departure begins to roll, with its whole SID in view, or its first point if it has none. */
export function showTakeOff(seconds: number, p: Plane): void {
  showMoment(seconds, p);
  const path = pathOf(p);
  const sid = sidFor(p);
  const exit = sid ? path.findIndex((point) => point.name === exitOf(sid)) : 0;
  const points = path.slice(0, Math.max(0, exit) + 1).map((point) => point.at);
  if (!isInView(points)) zoomTo([p, ...points], WIDE_METRES);
}

/** Brings a way in into view: as far as the traffic of the scenario uses it, or all of it. */
export function showWay(way: ArrivalRoute): void {
  const used = way.flights.flatMap(placesOf);
  zoomTo(used.length > 0 ? used : wayOf(way).pts, WIDE_METRES);
}
