import { app } from '../../app.ts';
import { circle, fill, stroke, trace, type Ctx, type Point } from './canvas.ts';
import { COLORS, FONT, setText } from './style.ts';

/** The route that is tried out, and its two ends. */
export function drawRoute(ctx: Ctx): void {
  const { from, to, result } = app.route;
  if (result) {
    trace(ctx, result.pts.map((p) => app.view.toScreen(p)));
    stroke(ctx, 'rgba(0,0,0,.6)', 8);
    stroke(ctx, COLORS.snap, 4.5);
  }
  for (const [key, letter] of [[from, 'A'], [to, 'B']] as const) {
    const junction = key === null ? undefined : app.airports.here?.network.junctions.get(key);
    if (junction) drawEnd(ctx, app.view.toScreen(junction), letter);
  }
}

function drawEnd(ctx: Ctx, [x, y]: Point, letter: string): void {
  circle(ctx, [x, y], 9);
  fill(ctx, COLORS.snap);
  stroke(ctx, COLORS.ink, 1.5);
  setText(ctx);
  ctx.font = `700 11px ${FONT}`;
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(letter, x, y + 0.5);
}
