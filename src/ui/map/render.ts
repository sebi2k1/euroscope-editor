import { app } from '../app.ts';
import type { Ctx } from './draw/canvas.ts';
import { drawFindings } from './draw/findings.ts';
import { drawHover, drawLit, drawSelection } from './draw/marks.ts';
import { drawNetwork } from './draw/network.ts';
import { drawDifferences, drawOsm } from './draw/osm.ts';
import { penFor } from './draw/pen.ts';
import { drawPlugin } from './draw/plugins.ts';
import { drawRoute } from './draw/route.ts';
import { drawLabels, drawLines, drawPoints, drawRegions, drawRunways } from './draw/sector.ts';
import { drawSketch } from './draw/sketch.ts';
import { drawTraffic } from './draw/traffic.ts';
import type { Now } from './transient.ts';

/** The sector file with all that lies under or over it. */
export function drawBase(ctx: Ctx): void {
  ctx.fillStyle = app.look.background;
  ctx.fillRect(0, 0, app.view.width, app.view.height);
  const pen = penFor(ctx);
  drawRegions(pen);
  drawPlugin(pen, app.groundRadar);
  drawLines(pen);
  drawRunways(pen);
  drawPoints(pen);
  drawLabels(pen);
  // TopSky draws over the sector file.
  drawPlugin(pen, app.topsky);
  drawOsm(pen);
}

/** What changes with every movement of the pointer: the network, the traffic, the selection and what the tools do. */
export function drawOverlay(ctx: Ctx, now: Now): void {
  ctx.clearRect(0, 0, app.view.width, app.view.height);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  drawNetwork(ctx, now);
  if (app.panel === 'route') drawRoute(ctx);
  if (app.panel === 'checks') drawFindings(ctx);
  if (app.panel === 'osm') drawDifferences(ctx);
  drawTraffic(ctx, now);
  drawHover(ctx, now);
  drawSelection(ctx, now);
  drawLit(ctx);
  drawSketch(ctx, now);
}
