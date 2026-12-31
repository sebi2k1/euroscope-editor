import type { LatLon } from '../../../core/geo/coords.ts';
import type { Role } from '../../../core/scenario/role.ts';
import { app } from '../../app.ts';
import { filled } from '../../icons.tsx';
import type { Ctx } from './canvas.ts';

/** Blue for departures and yellow for arrivals, like the colours of paper strips. */
export const ROLE_COLORS: Record<Role, string> = { departure: '#7cc4ff', arrival: '#ffe08a', vehicle: '#e8b339', other: '#d5dcda' };

const AIRCRAFT = new Path2D(filled('aircraft'));
/** Seen from above, a box with a windscreen. */
const VEHICLE = new Path2D('M7 4h6v13H7z M8.2 5.5v2.6h3.6V5.5z');

export function drawPlane(ctx: Ctx, at: LatLon, heading: number, role: Role, color: string): void {
  const symbol = role === 'vehicle' ? VEHICLE : AIRCRAFT;
  ctx.save();
  ctx.translate(...app.view.toScreen(at));
  ctx.rotate(((heading + app.view.rotation) * Math.PI) / 180);
  // The symbols are drawn on a grid of 20 by 20.
  ctx.translate(-10, -10);
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = 'rgba(8,10,13,.9)';
  ctx.stroke(symbol);
  ctx.fillStyle = color;
  ctx.fill(symbol, 'evenodd');
  ctx.restore();
}
