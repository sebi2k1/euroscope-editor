import { distance, type LatLon } from '../../core/geo/coords.ts';
import { app } from '../app.ts';
import { boxOf } from '../map/view.ts';

/** What is further away than this belongs to another airport. */
const AROUND_METRES = 9000;
const [PADDING_PX, LEAST_METRES] = [60, 1500];

export function zoomTo(points: readonly LatLon[], metres = 260): void {
  if (points.length === 0) return;
  app.view.release();
  app.view.fit(boxOf(points), 90, metres);
  app.changed();
}

/** Moves the map if the points aren't in view, or too close together to be seen. */
export function bringIntoView(points: readonly LatLon[]): void {
  const size = Math.max(...points.map((p) => distance(p, points[0])), 0) / app.view.metresPerPixel();
  if (!isInView(points) || size < 40) zoomTo(points);
}

export function isInView(points: readonly LatLon[]): boolean {
  const { width, height } = app.view;
  return points.map((p) => app.view.toScreen(p)).every(([x, y]) => x > 30 && y > 30 && x < width - 30 && y < height - 30);
}

/** The whole airport, and with a scenario the second time all its traffic. */
export function fit(): void {
  if (app.mode === 'traffic' && app.view.kept === showWholeAirport) fitTraffic();
  else fitAirport();
}

const fitAirport = (): void => keep(showWholeAirport);
export const fitTraffic = (): void => keep(showAllTraffic);

/** Back to the view that the screen, or the airport, was opened with. */
export function goHome(): void {
  const { area, rotation = 0 } = app.screens.content ?? {};
  app.view.rotation = rotation;
  keep(area ? () => app.view.showArea(area, rotation) : showWholeAirport);
}

function keep(show: () => void): void {
  app.view.keep(show);
  app.redraw();
}

function showWholeAirport(): void {
  const { here } = app.airports;
  if (!here) return;
  const own = [...here.pieces.flatMap((p) => p.pts), ...here.runways.flatMap((r) => r.ends)].filter((p) => distance(p, here) < AROUND_METRES);
  app.view.fit(boxOf(own.length > 0 ? own : [here]), PADDING_PX, LEAST_METRES);
}

function showAllTraffic(): void {
  const { traffic } = app.scenarios;
  if (traffic) app.view.fit(boxOf([...traffic.planes, ...traffic.ils]), PADDING_PX, LEAST_METRES);
}
