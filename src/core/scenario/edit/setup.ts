import { EditError, type Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import { formatCoord } from '../../geo/notation.ts';
import type { RunwayDirection } from '../../sector/runways.ts';
import { isOnGround, MAX_ILS, ON_GROUND_FEET, type Plane, type Scenario } from '../scenario.ts';
import { EVERYONE, firstOwnerLine, isOnlyFor, ownerLineAbove, ownerText } from './owners.ts';
import { setPlane } from './plane.ts';
import { filledWord, plain, setFields, whole } from './values.ts';

/** Everything in a scenario besides the traffic. */

const KINDS = {
  AIRPORT_ALT: /^AIRPORT_ALT:/,
  ILS: /^ILS[^:]*:/,
  PERF: /^PERF(AC|LINE):/,
  HOLDING: /^HOLDING:/,
  ROUTE: /^ROUTE:/,
  METAR: /^METAR:/,
  CONTROLLER: /^CONTROLLER:/,
};
type Kind = keyof typeof KINDS;
/** In the order that EuroScope writes them. */
const ORDER = Object.keys(KINDS) as Kind[];

/** Adds lines below the last one of their kind, or else where EuroScope would write them. */
export function addSetup(tx: Tx, doc: LineDoc, kind: Kind, texts: string[]): void {
  const above = lastOfKind(doc, kind);
  if (above !== undefined) return void tx.insertAfter(doc, above, texts);
  const firstPlane = doc.sections[0].ids.find((id) => doc.text(id).startsWith('@'));
  const firstOwner = firstOwnerLine(doc, firstPlane);
  if (firstOwner !== undefined) tx.insertAfter(doc, firstOwner, texts);
  else tx.insertAt(doc, 0, firstPlane === undefined ? doc.sections[0].ids.length : doc.indexInSection(firstPlane), texts);
}

/** The last line of a kind, or of the nearest kind that comes before it. */
function lastOfKind(doc: LineDoc, kind: Kind): LineId | undefined {
  for (const k of ORDER.slice(0, ORDER.indexOf(kind) + 1).toReversed()) {
    const last = doc.sections[0].ids.findLast((id) => KINDS[k].test(doc.text(id)));
    if (last !== undefined) return last;
  }
  return undefined;
}

/** Removes a line of the setup. A controller takes its `PSEUDOPILOT` line along if nothing else needs it. */
export function removeSetup(tx: Tx, doc: LineDoc, line: LineId): void {
  const owner = KINDS.CONTROLLER.test(doc.text(line)) ? ownerLineAbove(doc, line) : undefined;
  tx.remove(doc, owner !== undefined && isOnlyFor(doc, owner, line) ? [owner, line] : [line]);
}

/** What stands on the ground goes along. */
export function setAirportAltitude(tx: Tx, doc: LineDoc, s: Scenario, value: string): void {
  const feet = value.trim();
  if (!/^-?\d+(\.\d+)?$/.test(feet)) throw new EditError('The elevation is a number of feet.');
  if (s.altitude) {
    const hasDecimals = doc.text(s.altitude.line).includes('.');
    setFields(tx, doc, s.altitude.line, [[1, hasDecimals && !feet.includes('.') ? `${feet}.0` : feet]]);
  } else addSetup(tx, doc, 'AIRPORT_ALT', [`AIRPORT_ALT:${feet}`]);
  // What is far below an elevation that was too high may well fly.
  const isNear = (plane: Plane, elevation: number) => Math.abs(plane.altitude - elevation) < ON_GROUND_FEET;
  const stands = s.planes.filter((p) => isOnGround(p, s) && (isNear(p, s.altitude?.feet ?? 0) || isNear(p, Number(feet))));
  for (const p of stands) setPlane(tx, doc, s, p, { altitude: Number(feet) });
}

export function addIls(tx: Tx, doc: LineDoc, s: Scenario, direction: RunwayDirection): void {
  if (s.ils.some((i) => i.runway === direction.runway)) throw new EditError(`Runway ${direction.runway} is already there.`);
  if (s.ils.length >= MAX_ILS) throw new EditError(`EuroScope takes ${MAX_ILS} runways at most. Remove one first.`);
  const like = s.ils[0] && doc.text(s.ils[0].line).split(':')[1].trim();
  addSetup(tx, doc, 'ILS', [ilsText(direction, like)]);
}

function ilsText({ runway, from, to }: RunwayDirection, like = '0.0000000'): string {
  const positions = [from, to].flatMap(({ lat, lon }) => [formatCoord(lat, 'lat', like), formatCoord(lon, 'lon', like)]);
  return [`ILS${runway}`, ...positions].join(':');
}

/** A scenario without traffic, the way EuroScope writes one. */
export function newScenario(runways: readonly RunwayDirection[], feet: number | undefined): string {
  const altitude = feet === undefined ? [] : [`AIRPORT_ALT:${feet.toFixed(1)}`, ''];
  return [ownerText(EVERYONE), '', ...altitude, ...runways.slice(0, MAX_ILS).map((r) => ilsText(r)), ''].join('\r\n');
}

export function setNamedRoute(tx: Tx, doc: LineDoc, s: Scenario, name: string, points: readonly string[]): void {
  const known = s.routes.find((r) => r.name === name);
  if (known) setFields(tx, doc, known.line, [[2, points.join(' ')]]);
  else addSetup(tx, doc, 'ROUTE', [`ROUTE:${plain(name, 'A name')}:${points.join(' ')}`]);
}

/** Changes a holding, or adds one without a `line`. */
export function setHolding(tx: Tx, doc: LineDoc, line: LineId | null, v: { point: string; course: string; turn: string }): void {
  const point = filledWord(v.point, 'The point of a holding');
  const course = whole(v.course, 'The course');
  if (Number(course) > 360) throw new EditError('The course is a number from 0 to 360.');
  if (line === null) addSetup(tx, doc, 'HOLDING', [`HOLDING:${point}:${course}:${v.turn}`]);
  else setFields(tx, doc, line, [[1, point], [2, course], [3, v.turn]]);
}

/** Changes a controller, or adds one without a `line`. */
export function setController(tx: Tx, doc: LineDoc, s: Scenario, line: LineId | null, v: { callsign: string; frequency: string }): void {
  const callsign = filledWord(v.callsign, 'The callsign of a controller');
  const frequency = v.frequency.trim();
  if (!/^\d{3}\.\d{3}$/.test(frequency)) throw new EditError('A frequency looks like 118.305.');
  if (s.controllers.some((c) => c.line !== line && c.callsign === callsign)) throw new EditError(`${callsign} is already there.`);
  if (line !== null) return setFields(tx, doc, line, [[1, callsign], [2, frequency]]);
  // The last one may have been given to somebody. The new one goes to the same.
  const last = s.controllers.at(-1);
  const owner = last && ownerLineAbove(doc, last.line);
  addSetup(tx, doc, 'CONTROLLER', [...(owner === undefined ? [] : [doc.text(owner)]), `CONTROLLER:${callsign}:${frequency}`]);
}

/** Without a text, the line goes. */
export function setMetar(tx: Tx, doc: LineDoc, s: Scenario, value: string): void {
  const text = value.trim();
  if (/[\r\n]/.test(text)) throw new EditError('A METAR is one line.');
  if (!s.metar) {
    if (text !== '') addSetup(tx, doc, 'METAR', [`METAR:${text}`]);
  } else if (text === '') tx.remove(doc, [s.metar.line]);
  else tx.set(doc, s.metar.line, `METAR:${text}`);
}
