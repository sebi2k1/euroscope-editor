import type { LineDoc, LineId, Section } from '../files/linedoc.ts';
import { colonFields } from './fields.ts';

/** A `SID` or `STAR` line of the .ese. German files hold the transitions to the approach as STARs. */
export interface Procedure {
  id: LineId;
  kind: 'SID' | 'STAR';
  airport: string;
  runway: string;
  name: string;
  points: string[];
}

export function parseProcedures(doc: LineDoc, section: Section): Procedure[] {
  const found: Procedure[] = [];
  for (const id of section.ids.slice(1)) {
    const [kind, airport, runway, name, points] = colonFields(doc.text(id));
    if ((kind === 'SID' || kind === 'STAR') && points) found.push({ id, kind, airport, runway, name, points: points.split(/\s+/) });
  }
  return found;
}

/** The point that a SID leads to. */
export const exitOf = (sid: Procedure): string => sid.points[sid.points.length - 1];
