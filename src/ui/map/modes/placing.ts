import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { addArrival, addDeparture } from '../../traffic/adding.ts';
import type { Placement } from '../../traffic/placing.ts';
import { arrivalAt, departureAt } from '../pointer/placements.ts';
import type { Transient } from '../transient.ts';
import { showPlane } from './drags.ts';
import type { Mode } from './mode.ts';

/** Puts new things where one clicks. */

export const placingDepartures = (transient: Transient): Mode => placing(transient, departureAt, addDeparture);
export const placingArrivals = (transient: Transient): Mode => placing(transient, arrivalAt, addArrival);

const placing = (transient: Transient, placeAt: (x: number, y: number, isFree: boolean) => Placement | null, add: (to: Placement) => void): Mode => ({
  cursor: 'crosshair',
  hover: (x, y, isFree) => showPlane(transient, placeAt(x, y, isFree)),
  click({ x, y, isFree }) {
    const to = placeAt(x, y, isFree);
    if (to) add(to);
  },
});

export const placingTexts: Mode = {
  cursor: 'crosshair',
  hover: (x, y) => app.pointer.set({ at: app.view.toLatLon(x, y), hover: '' }),
  click: ({ x, y }) => actions.createLabel(app.view.toLatLon(x, y)),
};
