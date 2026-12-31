import { app } from '../app.ts';
import type { RouteTest } from '../state/route-test.ts';

/** Changes the places of the route, who is on the way, or what is being chosen on the map. */
export function setRoute(change: Partial<Pick<RouteTest, 'from' | 'to' | 'vehicle' | 'picking'>>): void {
  Object.assign(app.route, change);
  app.changed();
}
