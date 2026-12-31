import type { Tool } from '../../app.ts';
import type { Transient } from '../transient.ts';
import type { Mode } from './mode.ts';
import { picking } from './picking.ts';
import { placingArrivals, placingDepartures, placingTexts } from './placing.ts';
import { Selecting } from './selecting.ts';
import { Sketching } from './sketching.ts';

/** A tool, or the choice of the ends of a route. */
export type ModeName = Tool | 'picking';

export function modeFor(name: ModeName, transient: Transient): Mode {
  switch (name) {
    case 'select':
      return new Selecting(transient);
    case 'picking':
      return picking(transient);
    case 'departure':
      return placingDepartures(transient);
    case 'arrival':
      return placingArrivals(transient);
    case 'label':
      return placingTexts;
    default:
      return new Sketching(name, transient);
  }
}
