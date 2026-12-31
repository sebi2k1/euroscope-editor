import type { Junction } from '../../../core/sector/network.ts';
import { app } from '../../app.ts';
import type { Transient } from '../transient.ts';
import type { Mode } from './mode.ts';

const REACH_PX = 40;

/** Chooses where a route begins and ends. */
export const picking = (transient: Transient): Mode => ({
  cursor: 'crosshair',
  hover(x, y) {
    const junction = junctionAt(x, y);
    transient.set({ snap: junction ? { at: junction, label: nameOf(junction) } : null });
    app.pointer.set({ at: app.view.toLatLon(x, y), hover: '' });
  },
  click({ x, y }) {
    const junction = junctionAt(x, y);
    if (!junction) return;
    app.route.pick(junction.key);
    app.changed();
  },
});

/** The nearest end of a piece. */
function junctionAt(x: number, y: number): Junction | undefined {
  const away = (junction: Junction) => {
    const [jx, jy] = app.view.toScreen(junction);
    return Math.hypot(jx - x, jy - y);
  };
  const all = [...(app.airports.here?.network.junctions.values() ?? [])].map((junction) => ({ junction, pixels: away(junction) }));
  return all.filter((j) => j.pixels < REACH_PX).sort((a, b) => a.pixels - b.pixels)[0]?.junction;
}

const nameOf = ({ ends }: Junction): string => ends.find((e) => e.side === 1 && e.piece.end !== '')?.piece.end ?? ends[0].piece.name;
