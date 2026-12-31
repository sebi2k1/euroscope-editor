import type { LineDoc, LineId } from '../../files/linedoc.ts';

/** Which pseudo pilot has an aircraft or a controller: the last `PSEUDOPILOT` line above it says so. */

const FIRST_WORD = 'PSEUDOPILOT:';

export const EVERYONE = 'ALL';
export const ownerText = (owner: string): string => FIRST_WORD + owner;

const isOwner = (doc: LineDoc, line: LineId | undefined): line is LineId => line !== undefined && doc.text(line).startsWith(FIRST_WORD);

/** The `PSEUDOPILOT` line right above another line, if there is one. Empty lines in between don't matter when `far` is set. */
export function ownerLineAbove(doc: LineDoc, line: LineId, far = false): LineId | undefined {
  const { ids } = doc.sections[0];
  let i = doc.indexInSection(line) - 1;
  while (far && isBlank(doc, ids[i])) i--;
  return isOwner(doc, ids[i]) ? ids[i] : undefined;
}

/** The first `PSEUDOPILOT` line of a scenario, if it comes before a line. */
export function firstOwnerLine(doc: LineDoc, before: LineId | undefined): LineId | undefined {
  const { ids } = doc.sections[0];
  const first = ids.find((id) => isOwner(doc, id) || id === before);
  return isOwner(doc, first) ? first : undefined;
}

/** The next line that goes by the last `PSEUDOPILOT` line, or undefined if another one comes first. */
export function nextOwned(doc: LineDoc, after: LineId): LineId | undefined {
  const later = doc.sections[0].ids.slice(doc.indexInSection(after) + 1);
  const next = later.find((id) => isOwner(doc, id) || /^(@|CONTROLLER:)/.test(doc.text(id)));
  return isOwner(doc, next) ? undefined : next;
}

/** Whether a `PSEUDOPILOT` line can go together with the lines below it, down to `last`, without a change for what comes later. */
export function isOnlyFor(doc: LineDoc, ownerLine: LineId, last: LineId): boolean {
  return nextOwned(doc, last) === undefined || ownerIn(doc, ownerLine) === ownerBefore(doc, ownerLine);
}

const ownerIn = (doc: LineDoc, line: LineId): string => doc.text(line).slice(FIRST_WORD.length).trim() || EVERYONE;

function ownerBefore(doc: LineDoc, line: LineId): string {
  const earlier = doc.sections[0].ids.slice(0, doc.indexInSection(line));
  const last = earlier.findLast((id) => isOwner(doc, id));
  return last === undefined ? EVERYONE : ownerIn(doc, last);
}

export const isBlank = (doc: LineDoc, line: LineId | undefined): boolean => line !== undefined && doc.text(line).trim() === '';
