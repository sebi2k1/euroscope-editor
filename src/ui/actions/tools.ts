import { app, type Tool } from '../app.ts';
import { player } from '../player.ts';
import type { Drafts } from '../state/drafts.ts';
import { draftWay } from '../traffic/drafts.ts';
import { roleOf } from '../traffic/planes.ts';
import { showWay } from './traffic.ts';

/** Takes up a tool. The one for arrivals shows where they come from, unless all of them have landed already. */
export function useTool(tool: Tool): void {
  // New traffic is put where the others start.
  if (tool === 'departure' || tool === 'arrival') player.close();
  app.setTool(tool);
  if (app.tool !== 'arrival') return;
  const way = draftWay();
  if (way && (way.flights.length > 0 || !app.scenarios.traffic!.planes.some((p) => roleOf(p) === 'arrival'))) showWay(way);
}

/** Changes what a tool will draw. */
export function setDraft<Name extends keyof Drafts>(name: Name, change: Partial<Drafts[Name]>): void {
  app.drafts[name] = { ...app.drafts[name], ...change };
  app.changed();
}

/** Takes the last thing back that was chosen: the end of a route, the tool, the marked point, the selection or the player. */
export function letGo(): void {
  const { selection } = app;
  if (app.route.picking) {
    app.route.pick(null);
    app.changed();
  } else if (app.tool !== 'select') app.setTool('select');
  else if (selection && 'vertex' in selection && selection.vertex !== null) app.select({ ...selection, vertex: null });
  else if (selection) app.select(null);
  else player.close();
}
