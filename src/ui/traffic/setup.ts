import type { LineId } from '../../core/files/linedoc.ts';
import * as edit from '../../core/scenario/edit.ts';
import type { Controller, Holding } from '../../core/scenario/scenario.ts';
import type { Procedure } from '../../core/sector/procedures.ts';
import type { RunwayDirection } from '../../core/sector/runways.ts';
import { app } from '../app.ts';
import { change } from './edits.ts';

/** What buttons and fields change in the setup of a scenario. */

const doc = () => app.scenarios.current!.doc;
const traffic = () => app.scenarios.traffic!;

export const setElevation = (feet: string): void => change('Change elevation', (tx) => edit.setAirportAltitude(tx, doc(), traffic(), feet));
export const setMetar = (text: string): void => change('Change METAR', (tx) => edit.setMetar(tx, doc(), traffic(), text));
export const addRunway = (direction: RunwayDirection): void => change(`Add runway ${direction.runway}`, (tx) => edit.addIls(tx, doc(), traffic(), direction));
export const removeLine = (line: LineId, what: string): void => change(`Remove ${what}`, (tx) => edit.removeSetup(tx, doc(), line));

export function addRoutes(procedures: readonly Procedure[], what: string): void {
  change(`Add ${what}`, (tx) => {
    for (const { name, points } of procedures) edit.setNamedRoute(tx, doc(), traffic(), name, points);
  });
}

const NEW_HOLDING = { point: '', course: '360', turn: '1' };

/** Changes a holding, or adds one with null. */
export function setHolding(holding: Holding | null, values: Partial<typeof NEW_HOLDING>): void {
  const { point, course, turn } = { ...(holding ?? NEW_HOLDING), ...values };
  change(holding ? 'Change holding' : 'Add holding', (tx) => edit.setHolding(tx, doc(), holding?.line ?? null, { point, course, turn }));
}

/** What EuroScope writes for a controller without one. */
const NO_FREQUENCY = '199.998';

/** Changes a controller, or adds one with null. For another callsign, the .ese knows the frequency. */
export function setController(controller: Controller | null, values: { callsign?: string; frequency?: string }): void {
  const callsign = (values.callsign ?? controller?.callsign ?? '').trim().toUpperCase();
  const known = values.callsign === undefined ? undefined : app.files.ese?.model.positions.find((p) => p.callsign === callsign)?.frequency;
  const frequency = values.frequency ?? known ?? controller?.frequency ?? NO_FREQUENCY;
  change(controller ? 'Change controller' : `Add ${callsign}`, (tx) => edit.setController(tx, doc(), traffic(), controller?.line ?? null, { callsign, frequency }));
}
