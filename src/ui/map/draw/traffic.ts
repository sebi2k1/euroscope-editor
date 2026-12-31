import type { LatLon } from '../../../core/geo/coords.ts';
import type { Plane } from '../../../core/scenario/scenario.ts';
import { app } from '../../app.ts';
import { farAway, heading } from '../../format.ts';
import { player } from '../../player.ts';
import { draftWay } from '../../traffic/drafts.ts';
import type { Placement } from '../../traffic/placing.ts';
import { pathOf, roleOf, wholeRoute } from '../../traffic/planes.ts';
import { playback, shown, type Shown } from '../../traffic/playing.ts';
import { ownWay, wayOf } from '../../traffic/ways.ts';
import { turningDot } from '../pointer/planes.ts';
import type { Now } from '../transient.ts';
import { circle, fill, stroke, trace, writeTag, type Ctx } from './canvas.ts';
import { drawPlane, ROLE_COLORS } from './planes.ts';
import { drawGaps, drawTrails } from './playing.ts';
import { areaAround, Room } from './room.ts';
import { COLORS } from './style.ts';
import { writeTags, type Marked } from './tags.ts';
import { drawFinals, drawWay, drawWaysIn, lineOf } from './ways.ts';

/** The traffic of a scenario, where it starts or where it is by now. */
export function drawTraffic(ctx: Ctx, now: Now): void {
  if (!app.scenarios.traffic) return;
  const moving = now.plane?.of;
  const marked: Marked = { selected: new Set(app.selected.planes), hovered: now.hover?.kind === 'plane' ? now.hover.plane : null };
  const room = new Room();
  const all = shown();
  drawFinals(ctx);
  drawWaysIn(ctx);
  for (const plane of new Set([...marked.selected, ...(marked.hovered ? [marked.hovered] : [])])) if (plane !== moving) drawWayOf(ctx, plane, room);
  if (player.time !== null) {
    drawTrails(ctx, all, player.time);
    drawGaps(ctx, all, player.time, room);
  }
  const seen = all.filter(isInView);
  drawPlanes(ctx, seen, marked, moving);
  const dot = moving ? null : turningDot();
  if (dot) room.take(areaAround(dot.at, 14, 14));
  writeTags(ctx, seen, room, marked);
  if (dot) {
    circle(ctx, dot.at, 5);
    fill(ctx, '#fff');
    stroke(ctx, COLORS.ink, 1.5);
  }
  if (app.tool === 'arrival') drawDraftWay(ctx);
  if (now.plane) drawPlacement(ctx, now.plane.to, moving);
}

function isInView({ at }: Shown): boolean {
  const [x, y] = app.view.toScreen(at);
  return x > -40 && y > -40 && x < app.view.width + 40 && y < app.view.height + 40;
}

/** The way ahead of an aircraft. While the scenario plays, it is the line that it really flies. */
function drawWayOf(ctx: Ctx, plane: Plane, room: Room): void {
  const points = pathOf(plane);
  if (points.length === 0) return;
  const track = player.time === null ? undefined : playback().tracks.get(plane.id);
  drawWay(ctx, track ? lineOf(track) : [plane, ...points.map((p) => p.at)].map((p) => app.view.toScreen(p)), points, room);
}

/** Those that stand out go on top. */
function drawPlanes(ctx: Ctx, planes: readonly Shown[], { selected, hovered }: Marked, moving: Plane | undefined): void {
  const rank = ({ plane }: Shown) => Number(plane === hovered) + 2 * Number(selected.has(plane));
  for (const one of planes.toSorted((a, b) => rank(a) - rank(b))) {
    const { plane, at } = one;
    const isSelected = selected.has(plane);
    ctx.globalAlpha = plane === moving ? 0.35 : 1;
    if (rank(one) > 0) {
      circle(ctx, app.view.toScreen(at), 14.4);
      fill(ctx, 'rgba(8,10,13,.55)');
      stroke(ctx, isSelected ? COLORS.mark : 'rgba(255,255,255,.7)', 1.6);
    }
    drawPlane(ctx, at, one.heading, roleOf(plane), isSelected ? '#fff' : ROLE_COLORS[roleOf(plane)]);
  }
  ctx.globalAlpha = 1;
}

/** The way in that a new arrival would take. */
function drawDraftWay(ctx: Ctx): void {
  const draft = draftWay();
  if (!draft) return;
  const { pts, of } = wayOf(draft);
  if (pts.length === 0) return;
  // The place where it begins has the number of the point it leads to, but no name.
  const points = pts.map((at, i) => ({ at, name: of[i] === of[i + 1] ? '' : draft.route[of[i]].name }));
  ctx.globalAlpha = 0.75;
  drawWay(ctx, pts.map((p) => app.view.toScreen(p)), points, new Room(), ROLE_COLORS.arrival);
  ctx.globalAlpha = 1;
}

/** An aircraft that is being dragged or about to be added, and where it goes from there. */
function drawPlacement(ctx: Ctx, to: Placement, of: Plane | undefined): void {
  if (to.route && to.metres) {
    trace(ctx, [to, ...pointsAfter(to, of)].map((p) => app.view.toScreen(p)));
    stroke(ctx, COLORS.snap, 3);
  }
  const role = of ? roleOf(of) : app.tool === 'arrival' ? 'arrival' : 'departure';
  drawPlane(ctx, to, to.heading, role, to.label === '' ? '#fff' : COLORS.snap);
  writeTag(ctx, app.view, app.view.toScreen(to), to.metres ? [`${to.altitude} ft`, `${farAway(to.metres)} to go`] : [to.label || `${heading(to.heading)}°`]);
}

/** The points of its way that an arrival still has ahead, as far as their places are known. */
function pointsAfter(to: Placement, plane: Plane | undefined): LatLon[] {
  const { route } = plane ? wholeRoute(plane) : draftWay()!;
  const { pts, of } = plane ? ownWay(plane) : wayOf(draftWay()!);
  const first = route.length - to.route!.length;
  return pts.filter((_, i) => of[i] >= first && of[i] !== of[i + 1]);
}
