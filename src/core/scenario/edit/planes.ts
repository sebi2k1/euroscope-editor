import { EditError, type Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import { isOnEarth, type LatLon } from '../../geo/coords.ts';
import { formatCoord } from '../../geo/notation.ts';
import { parseScenario } from '../read.ts';
import type { Plane, Scenario } from '../scenario.ts';
import { EVERYONE, isBlank, isOnlyFor, nextOwned, ownerLineAbove, ownerText } from './owners.ts';
import { checkCallsign, setPlane } from './plane.ts';
import { planeLines } from './plane-lines.ts';
import { word } from './values.ts';

/** An aircraft with the `PSEUDOPILOT` line right above it, if it has one of its own. */
function blockOf(doc: LineDoc, plane: Plane): { owner: LineId | undefined; lines: LineId[]; first: LineId; last: LineId } {
  const [owner, lines] = [ownerLineAbove(doc, plane.id, true), planeLines(doc, plane)];
  return { owner, lines, first: owner ?? plane.id, last: lines[lines.length - 1] };
}

const lineNextTo = (doc: LineDoc, line: LineId, by: 1 | -1): LineId | undefined => doc.sections[0].ids[doc.indexInSection(line) + by];

export function deletePlanes(tx: Tx, doc: LineDoc, planes: readonly Plane[]): void {
  for (const plane of planes) {
    const { owner, lines, first, last } = blockOf(doc, plane);
    const isWhole = owner === undefined || isOnlyFor(doc, owner, last);
    const [before, after] = [lineNextTo(doc, first, -1), lineNextTo(doc, last, 1)];
    // One of the empty lines around it goes, too.
    const isApart = isWhole && isBlank(doc, after) && (before === undefined || isBlank(doc, before));
    tx.remove(doc, [...(owner !== undefined && isWhole ? [owner] : []), ...lines, ...(isApart ? [after!] : [])]);
  }
}

/** Copies an aircraft and puts the copy after it. Instructions with a time stay behind: they are for that one flight. */
export function copyPlane(tx: Tx, doc: LineDoc, s: Scenario, plane: Plane, callsign: string): LineId {
  const name = checkCallsign(callsign, s);
  const { owner, lines, first, last } = blockOf(doc, plane);
  const isApart = isBlank(doc, lineNextTo(doc, first, -1)) || isBlank(doc, lineNextTo(doc, last, 1));
  const texts = lines.map((id) => doc.text(id)).filter((text) => !text.startsWith('INSTRUCTION'));
  const above = [...(isApart ? [''] : []), ...(owner === undefined ? [] : [doc.text(owner)])];
  const id = tx.insertAfter(doc, last, [...above, ...texts])[above.length];
  const copy = parseScenario(doc).planes.find((p) => p.id === id)!;
  setPlane(tx, doc, { ...s, planes: [] }, copy, { callsign: name });
  return id;
}

/** Adds an aircraft at the end of a scenario that has none to copy. */
export function addPlane(tx: Tx, doc: LineDoc, s: Scenario, callsign: string, at: LatLon, altitude: number): LineId {
  const name = checkCallsign(callsign, s);
  if (!isOnEarth(at)) throw new EditError('This position isn’t on earth.');
  const end = doc.sections[0].ids.findLastIndex((id) => !isBlank(doc, id)) + 1;
  const [lat, lon] = [formatCoord(at.lat, 'lat', '0.0000000'), formatCoord(at.lon, 'lon', '0.0000000')];
  const above = [...(end > 0 ? [''] : []), ownerText(EVERYONE)];
  const lines = [`@N:${name}:1000:1:${lat}:${lon}:${Math.round(altitude)}:0:0:0`, `SIMDATA:${name}:*:*:15:1:0.010`, 'DELAY:1:2'];
  return tx.insertAt(doc, 0, end, [...above, ...lines])[above.length];
}

/** Gives an aircraft to another pseudo pilot. What comes after it keeps the one it has. */
export function setOwner(tx: Tx, doc: LineDoc, plane: Plane, owner: string): void {
  const name = word(owner, 'A callsign') || EVERYONE;
  if (name === plane.owner) return;
  const { owner: line, last } = blockOf(doc, plane);
  const next = nextOwned(doc, last);
  if (next !== undefined) tx.insertAt(doc, 0, doc.indexInSection(next), [ownerText(plane.owner)]);
  if (line === undefined) tx.insertAt(doc, 0, doc.indexInSection(plane.id), [ownerText(name)]);
  else tx.set(doc, line, ownerText(name));
}
