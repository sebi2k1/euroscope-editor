import type { Tx } from './files/history.ts';
import type { LineDoc, LineId } from './files/linedoc.ts';
import type { LatLon } from './geo/coords.ts';

/** Everything that the checks can find. A check never changes anything by itself. */

export type Severity = 'error' | 'warning' | 'info';

interface Rule {
  severity: Severity;
  title: string;
  why: string;
}

export const RULES = {
  side: { severity: 'error', title: 'Exit on the wrong side', why: 'LEFT and RIGHT are as seen when landing.' },
  short: { severity: 'error', title: 'Fewer than two points', why: 'EuroScope can’t connect it to anything.' },
  unsplit: { severity: 'warning', title: 'End touches the middle of a piece', why: 'Pieces join only at their ends. Split the other one there.' },
  gap: { severity: 'warning', title: 'Ends nearly meet', why: 'Here, only equal coordinates join. EuroScope’s own limit isn’t documented.' },
  backwards: { severity: 'warning', title: 'End name at the connected end', why: 'The name belongs to the last point. Here that is the connected one.' },
  twin: { severity: 'warning', title: 'Same piece twice', why: 'Both run through the same points.' },
  speed: { severity: 'warning', title: 'No usable speed', why: 'Missing, zero or not a number.' },
  unusable: { severity: 'warning', title: 'Usage flag 0', why: 'Nobody may use it.' },
  runway: { severity: 'warning', title: 'Exit for an unknown runway', why: 'The .sct has no such runway near it.' },
  start: { severity: 'warning', title: 'Exit starts beside the runway', why: 'More than 30 m from the centreline.' },
  island: { severity: 'info', title: 'Not connected to the main network', why: 'Can be deliberate.' },
  exitend: { severity: 'info', title: 'Exit doesn’t end at a taxiway end', why: 'Some real files do this. What EuroScope makes of it isn’t documented.' },
  exitorder: { severity: 'info', title: 'Exits not in order of distance', why: 'EuroScope takes the first one it can use, so this can be deliberate.' },
  endname: { severity: 'info', title: 'End name used more than once', why: 'Several pieces end there.' },
  flag: { severity: 'info', title: 'Unusual usage flag', why: '1 aircraft, 2 vehicles, 3 both. An end name must start with a letter, or it is read as the flag.' },
  repeat: { severity: 'info', title: 'Same point twice in a row', why: 'Harmless, but harder to edit.' },
  line: { severity: 'warning', title: 'Line not in the format', why: 'It stays in the file as it is.' },
  color: { severity: 'warning', title: 'Colour not defined', why: 'The .sct has no #define for this name.' },
  area: { severity: 'warning', title: 'Region with fewer than three points', why: 'There is nothing to fill.' },
  screen: { severity: 'info', title: 'Screen shows something unknown', why: 'It isn’t in the open .sct and .ese.' },
  callsign: { severity: 'error', title: 'Callsign used twice', why: 'Every aircraft needs one of its own.' },
  owner: { severity: 'error', title: 'Line for another aircraft', why: 'It names a different callsign than the aircraft above it.' },
  elevation: { severity: 'error', title: 'No elevation', why: 'Set it in the setup. EuroScope takes aircraft at this altitude as on the ground.' },
  landing: { severity: 'warning', title: 'No ILS for this runway', why: 'The simulator only lands where the setup has the runway.' },
  many: { severity: 'warning', title: 'More than four runways', why: 'EuroScope takes four at most.' },
  point: { severity: 'warning', title: 'Unknown point', why: 'It isn’t in the open .sct. Perhaps from another cycle.' },
  sid: { severity: 'warning', title: 'Departure without a SID', why: 'The route begins like none in the open .ese. Perhaps from another cycle.' },
  direction: { severity: 'warning', title: 'SID in the other direction', why: 'Its runway points away from those in the setup.' },
  leads: { severity: 'warning', title: 'SID leads elsewhere', why: 'The flight plan has none of its points.' },
  planned: { severity: 'warning', title: 'Another SID than planned', why: 'The flight plan names a different one.' },
  rolling: { severity: 'warning', title: 'Beside the taxiways', why: 'More than 40 m from the ground network and the runways.' },
  together: { severity: 'warning', title: 'Two at one place', why: 'Both appear there in the same minute.' },
  frequency: { severity: 'warning', title: 'Another frequency', why: 'The open .ese has a different one for this controller.' },
  named: { severity: 'info', title: 'Route differs from the SID or STAR', why: 'The open .ese has other points under this name.' },
} satisfies Record<string, Rule>;
export type RuleName = keyof typeof RULES;

export interface Finding {
  rule: RuleName;
  text: string;
  doc: LineDoc;
  line: LineId;
  at?: LatLon;
  /** The piece it is about, to select it. */
  piece?: LineId;
  /** The same for an aircraft of a scenario. */
  plane?: LineId;
  fix?: { label: string; run: (tx: Tx) => void };
}
