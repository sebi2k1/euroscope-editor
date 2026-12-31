import { distance } from '../../geo/coords.ts';
import { nextName, taxiwayOf } from '../../sector/names.ts';
import { lettersOf } from '../names.ts';
import type { StandNames } from '../stand-names.ts';
import { endName, newName, numberLike, patternOf, withNumber } from './names.ts';
import { endOf, isLane, type Part, type Plan } from './plan.ts';

const TAXI_SPEED = '15';
const STAND_SPEED = '10';

const usable = (speed: string | undefined, otherwise: string): string => (speed && /^\d+$/.test(speed) && Number(speed) > 0 ? speed : otherwise);

/** Gives everything new its names, speed and usage flag, like what is there. `known` are the names to count on from. */
export function nameNew(plan: Plan, stands: StandNames, known: readonly string[]): void {
  const names = [...known];
  const lanes = plan.fresh.filter(isLane);
  inheritFromNeighbours(plan, lanes);
  const last = [...plan.parts.keys()].at(-1);
  for (const part of lanes) {
    part.name = newName(part.name || 'NEW', names);
    part.speed = usable(part.speed || last?.speed, TAXI_SPEED);
    names.push(part.name);
  }
  for (const part of plan.all()) if (part.holding) part.end = holdingName(plan, taxiwayOf(part.name), part.holding);
  for (const part of plan.fresh) if (part.stand !== undefined) nameStand(plan, stands, names, part, part.stand);
}

/** What OpenStreetMap has no name for belongs to the taxiway that it meets. That one may be new and get its name first. */
function inheritFromNeighbours(plan: Plan, lanes: readonly Part[]): void {
  let isDone = false;
  while (!isDone) {
    isDone = true;
    for (const part of lanes) {
      const next = plan.meeting(part).filter((other) => isLane(other) && other.flag !== 0 && other.flag !== 2);
      const named = next.find((other) => other.name !== '');
      const known = next.find((other) => other.speed !== '');
      if (part.name === '' && named) [part.name, isDone] = [taxiwayOf(named.name), false];
      if (part.speed === '' && known) [part.speed, part.flag, isDone] = [known.speed, known.flag, false];
    }
  }
}

/** Like the nearest stand whose piece has its number in the name. */
function nameStand(plan: Plan, stands: StandNames, names: readonly string[], part: Part, stand: string): void {
  const ref = stands.written(stand);
  part.stand = ref;
  const lane = plan.endingAt(part.pts[0]).find(isLane);
  const like = standLike(plan, part);
  part.speed = usable(like?.speed, STAND_SPEED);
  if (!like) {
    part.end = endName('', ref);
    part.name = lane ? `${taxiwayOf(lane.name)}/${ref}` : ref;
    return;
  }
  if (like.flag !== 0) part.flag = like.flag;
  const usualPrefix = lettersOf(ref) === '' ? like.end.slice(0, like.end.length - like.stand!.length) : '';
  part.end = endName(stands.prefixNear(ref, endOf(part)) ?? usualPrefix, ref);
  const numbered = withNumber(like.name, like.end, like.stand!);
  if (!numbered) {
    part.name = nextName(lane?.name ?? like.name, names);
    return;
  }
  // L/12 leads there from L. From K it is K/13.
  const isNamedAfterLane = plan.meeting(like).some((other) => `${taxiwayOf(other.name)}/` === numbered.front);
  const front = lane && isNamedAfterLane ? `${taxiwayOf(lane.name)}/` : numbered.front;
  part.name = front + numberLike(like.end, numbered.number, part.end);
}

function standLike(plan: Plan, part: Part): Part | undefined {
  const away = (other: Part) => distance(endOf(other), endOf(part));
  const stands = plan.all().filter((other) => other.stand && other.end !== '').sort((a, b) => away(a) - away(b));
  return stands.find((other) => withNumber(other.name, other.end, other.stand!)) ?? stands[0];
}

/** What most others are called, with this taxiway. Those for low visibility have names of their own. */
function holdingName(plan: Plan, taxiway: string, which: 'near' | 'far'): string {
  const all = plan.all();
  const patterns = all.filter((part) => part.stand === undefined).flatMap((part) => patternOf(part.end, taxiwayOf(part.name)) ?? []);
  const isForLowVisibility = (pattern: string) => /CAT/i.test(pattern);
  const near = mostFrequent(patterns.filter((pattern) => !isForLowVisibility(pattern))) ?? '*';
  const pattern = which === 'near' ? near : (mostFrequent(patterns.filter(isForLowVisibility)) ?? `${near}_CAT2`);
  const name = pattern.replace('*', () => taxiway);
  const isFree = (wanted: string) => all.every((part) => part.end !== wanted);
  let next = name;
  for (let n = 2; !isFree(next); n++) next = `${name}_${n}`;
  return next;
}

const mostFrequent = (values: readonly string[]): string | undefined =>
  [...Map.groupBy(values, (value) => value).values()].sort((a, b) => b.length - a.length)[0]?.[0];

