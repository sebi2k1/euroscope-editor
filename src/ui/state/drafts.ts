import type { LineId } from '../../core/files/linedoc.ts';
import type { Wishes } from '../../core/traffic/candidates.ts';
import type { Known } from '../../core/traffic/proposals.ts';

export interface FlightDraft {
  wishes: Wishes;
  /** The minute. */
  start: number | null;
  /** Proposals that weren't taken. */
  refused: readonly Known[];
}

export const NEW_FLIGHT: FlightDraft = { wishes: { callsign: '', type: '', airport: '' }, start: null, refused: [] };

/** What new things get when they are drawn. Empty fields are taken over from the neighbours. */
export interface Drafts {
  taxi: { name: string; speed: string; flag: number | null | 'same'; end: string };
  exit: { name: string; speed: string };
  area: { name: string; color: string };
  line: { group: string; color: string };
  label: { group: string; text: string };
  /** Runway and SID, by the line of the SID. */
  departure: FlightDraft & { runway: string; sid: LineId | null };
  /** The way in, by the names of its points. */
  arrival: FlightDraft & { way: string; altitude: number | null };
}

export const emptyDrafts = (): Drafts => ({
  taxi: { name: '', speed: '', flag: 'same', end: '' },
  exit: { name: '', speed: '' },
  area: { name: '', color: '' },
  line: { group: '', color: '' },
  label: { group: '', text: '' },
  departure: { ...NEW_FLIGHT, runway: '', sid: null },
  arrival: { ...NEW_FLIGHT, way: '', altitude: null },
});
