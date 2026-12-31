import type { LineId } from '../../../core/files/linedoc.ts';
import { typeOf, type Plane } from '../../../core/scenario/scenario.ts';
import { sampleAt, type Sample } from '../../../core/simulation/track.ts';
import { app } from '../../app.ts';
import { level } from '../../format.ts';
import { player } from '../../player.ts';
import { roleOf, wayName } from '../../traffic/planes.ts';
import { playback, type Shown } from '../../traffic/playing.ts';
import { outlined, type Ctx, type Point } from './canvas.ts';
import { ROLE_COLORS } from './planes.ts';
import { areaAround, Room, type Area } from './room.ts';
import { COLORS, setText } from './style.ts';

const LINE_PX = 13;
const MOST_LINES = 5;
/** Closer than this on the screen, aircraft share a tag. */
const STACK_PX = 9;
/** Metres per pixel up to which all tags also have type and route. */
const ALL_UP_TO = 1.2;

/** The aircraft that stand out. */
export interface Marked {
  selected: ReadonlySet<Plane>;
  hovered: Plane | null;
}

interface Placed extends Shown {
  spot: Point;
}

interface TagLine {
  text: string;
  plane?: Plane;
}

/** Where the lines of the tags were drawn last. A click on one selects its aircraft. */
let rows: (Area & { id: LineId })[] = [];

export function taggedAt(x: number, y: number): Plane | undefined {
  const row = rows.find((r) => x >= r.x - 2 && x <= r.x + r.w + 2 && y >= r.y && y < r.y + r.h);
  return row && app.scenarios.plane(row.id);
}

/** Callsigns next to the symbols. Aircraft that start at the same place share one list. */
export function writeTags(ctx: Ctx, all: readonly Shown[], room: Room, marked: Marked): void {
  rows = [];
  if (!app.layers.names) return;
  const stacks = stacksOf(all.map((s) => ({ ...s, spot: app.view.toScreen(s.at) })));
  const symbols = new Room();
  for (const [{ spot }] of stacks) symbols.take(areaAround(spot, 16, 16));
  const isMarked = (stack: readonly Placed[]) => stack.some(({ plane }) => marked.selected.has(plane) || plane === marked.hovered);
  setText(ctx, 'left');
  // Those that stand out choose their places first.
  for (const stack of stacks.toSorted((a, b) => Number(isMarked(b)) - Number(isMarked(a)))) {
    const lines = stack.length > 1 ? listOf(stack, marked) : linesOf(stack[0], marked);
    const width = Math.max(...lines.map(({ text }) => ctx.measureText(text).width));
    const places = placesBeside(stack[0].spot, width, lines.length * LINE_PX);
    const place = places.find((a) => room.isFree(a) && symbols.isFree(a)) ?? (stack.some(({ plane }) => isAlwaysTagged(plane, marked)) ? places[0] : undefined);
    if (!place) continue;
    room.take(place);
    writeTag(ctx, lines, place, marked);
  }
}

/** In the order in which they start. */
function stacksOf(all: readonly Placed[]): Placed[][] {
  const stacks: Placed[][] = [];
  for (const one of all.toSorted((a, b) => a.plane.start - b.plane.start)) {
    const stack = stacks.find(([{ spot }]) => Math.hypot(spot[0] - one.spot[0], spot[1] - one.spot[1]) < STACK_PX);
    if (stack) stack.push(one);
    else stacks.push([one]);
  }
  return stacks;
}

/** One alone always shows its tag. Those of many would only cover each other. */
const isAlwaysTagged = (plane: Plane, { selected, hovered }: Marked): boolean => plane === hovered || (selected.size === 1 && selected.has(plane));

/** Those that stand out are in the list whatever their place in the stack. */
function listOf(stack: readonly Placed[], { selected, hovered }: Marked): TagLine[] {
  const planes = stack.map(({ plane }) => plane);
  const isMarked = (p: Plane) => selected.has(p) || p === hovered;
  const listed = [...new Set([...planes.filter(isMarked), ...planes])].slice(0, MOST_LINES);
  const lines = planes.filter((p) => listed.includes(p)).map((plane): TagLine => ({ text: titleOf(plane), plane }));
  const left = planes.length - lines.length;
  return left > 0 ? [...lines, { text: `+ ${left}` }] : lines;
}

function linesOf({ plane, sample }: Placed, marked: Marked): TagLine[] {
  const more = [typeOf(plane), wayName(plane)].filter((v) => v).join(' ');
  const isLong = more !== '' && (sample || app.view.metresPerPixel() < ALL_UP_TO || isAlwaysTagged(plane, marked));
  return [titleOf(plane), ...(sample ? [levelAndSpeed(plane, sample)] : []), ...(isLong ? [more] : [])].map((text) => ({ text, plane }));
}

const titleOf = ({ callsign, start }: Plane): string => (player.time === null && start > 0 ? `${start}′ ${callsign}` : callsign);

/** Altitude in hundreds of feet with an arrow while it changes, and the speed, as EuroScope's tags have them. */
function levelAndSpeed(plane: Plane, { altitude, speed }: Sample): string {
  const next = sampleAt(playback().tracks.get(plane.id)!, player.time! + 4)?.altitude ?? altitude;
  const trend = next > altitude + 5 ? '↑' : next < altitude - 5 ? '↓' : ' ';
  return `${level(altitude)}${trend}${Math.round(speed)}`;
}

/** Right of the symbol, left of it, below and above. */
const placesBeside = ([x, y]: Point, w: number, h: number): Area[] => [
  { x: x + 14, y: y - 9, w, h },
  { x: x - 14 - w, y: y - 9, w, h },
  { x: x - w / 2, y: y + 13, w, h },
  { x: x - w / 2, y: y - 13 - h, w, h },
];

function writeTag(ctx: Ctx, lines: readonly TagLine[], { x, y, w }: Area, { selected }: Marked): void {
  lines.forEach(({ text, plane }, i) => {
    const top = y + i * LINE_PX;
    outlined(ctx, text, x, top + 7, !plane ? COLORS.muted : selected.has(plane) ? '#fff' : ROLE_COLORS[roleOf(plane)]);
    if (plane) rows.push({ id: plane.id, x, y: top, w, h: LINE_PX });
  });
}
