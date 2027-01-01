import * as edit from '../../core/scenario/edit.ts';
import type { PlaneValues } from '../../core/scenario/edit.ts';
import { landsOn, type Plan, type Plane } from '../../core/scenario/scenario.ts';
import type { Wishes } from '../../core/traffic/candidates.ts';
import { requestOut } from '../../core/traffic/departures.ts';
import { upTo } from '../../core/traffic/descent.ts';
import type { FlightRole, Proposal } from '../../core/traffic/proposals.ts';
import { withAltitudes } from '../../core/traffic/reroute.ts';
import { app } from '../app.ts';
import { NEW_FLIGHT } from '../state/drafts.ts';
import { draftSid, draftWay, likeArrival, likeDeparture, newArrival, newDeparture, nextArrival, nextCallsign } from './drafts.ts';
import { change, setPlanes } from './edits.ts';
import type { Placement } from './placing.ts';
import { flownBy, hasLanded, procedureOf, roleOf, sidFor } from './planes.ts';
import { isTrafficKnown, otherEnd, proposalFor } from './proposals.ts';
import { openRunway, withNewSid, withNewStar } from './routing.ts';
import { parkedAt } from './stands.ts';

/** New flights: as they are proposed, or else as they were typed, and in the rest like one that is there already. */

type NewPlane = Partial<PlaneValues> & { callsign: string };

export function addDeparture(at: Placement): void {
  const { departure } = app.drafts;
  const proposal = newDeparture(at.leadIn);
  const like = likeDeparture(proposal);
  if (add(like, at, { start: departure.start ?? 0, ...departureValues(proposal, like) })) app.drafts.departure = { ...departure, ...NEW_FLIGHT };
}

export function addArrival(at: Placement): void {
  const { arrival } = app.drafts;
  const landed = at.metres === 0;
  const like = likeArrival(landed);
  const start = arrival.start ?? (landed ? 0 : nextArrival(draftWay()?.runway));
  // What a flight in the air is to go down to means nothing on the runway.
  const request = landed ? (like && hasLanded(like) ? {} : { request: null }) : { request: at.request };
  if (add(like, at, { start, route: at.route ?? [], ...request, ...arrivalValues(like, landed) })) app.drafts.arrival = { ...arrival, ...NEW_FLIGHT, altitude: null };
}

function departureValues(proposal: Proposal | undefined, like: Plane | undefined): NewPlane {
  const sid = draftSid();
  return proposal ? proposedValues(proposal, 'departure', like) : typedValues(app.drafts.departure.wishes, 'departure', like, sid && withNewSid(like, sid));
}

function arrivalValues(like: Plane | undefined, landed: boolean): NewPlane {
  const [proposal, star] = [newArrival(), landed ? undefined : draftWay()?.star];
  return proposal ? proposedValues(proposal, 'arrival', like) : typedValues(app.drafts.arrival.wishes, 'arrival', like, star && withNewStar(like, star));
}

/** An arrival keeps its way in, and a departure gets a new way out. */
const proposedValues = ({ callsign, type, airport, cruise, plan, ...way }: Proposal, role: FlightRole, like: Plane | undefined): NewPlane => ({
  callsign,
  newPlan: { ...endsOf(role, airport.code), type, cruise: String(cruise), remarks: voiceOf(like), route: plan },
  ...(role === 'departure' && upTo(cruise, wayOut(way, like))),
});

/** `/v/`, `/r/` or `/t/`. All else in the remarks is about that one flight. */
const voiceOf = (p: Plane | undefined): string => /\/[vrt]\//i.exec(p?.plan?.remarks ?? '')?.[0] ?? '';

const typedValues = ({ callsign, type, airport }: Wishes, role: FlightRole, like: Plane | undefined, route: Partial<PlaneValues> = {}): NewPlane => ({
  callsign: callsign || nextCallsign(like),
  ...route,
  plan: { ...route.plan, ...endsOf(role, airport), ...(type && { type }) },
});

/** The airports of a flight plan. An empty one at the other end stays as it was. */
function endsOf(role: FlightRole, other: string): Partial<Plan> {
  const [here, there] = role === 'departure' ? (['from', 'to'] as const) : (['to', 'from'] as const);
  return { [here]: app.scenarios.home ?? '', ...(other && { [there]: other }) };
}

/** Over the SID and on, with the altitudes of the similar flight. Without a SID it is empty. */
function wayOut({ points, procedure: sid }: Pick<Proposal, 'points' | 'procedure'>, like: Plane | undefined): Pick<PlaneValues, 'route'> & Partial<PlaneValues> {
  const route = [...withAltitudes(sid?.points ?? [], like ? flownBy(like) : []), ...points.map((name) => ({ name, altitude: '' }))];
  return { route, ...(like && { request: requestOut(like, route, sidFor(like), sid) }) };
}

/** Adds an aircraft and shows its form. False if it was refused. */
function add(like: Plane | undefined, at: Placement, values: NewPlane): boolean {
  const isDone = change(`Add ${values.callsign}`, (tx) => {
    const runway = landsOn(values.route ?? null);
    if (runway !== null) openRunway(tx, runway);
    const { doc } = app.scenarios.current!;
    const id = like ? edit.copyPlane(tx, doc, app.scenarios.traffic!, like, values.callsign) : edit.addPlane(tx, doc, app.scenarios.traffic!, values.callsign, at, at.altitude);
    edit.setPlane(tx, doc, app.scenarios.traffic!, app.scenarios.plane(id)!, { at, heading: at.heading, altitude: at.altitude, ...withDefaults(values, like) });
    app.selection = { kind: 'planes', ids: [id] };
    return true;
  });
  if (!isDone) return false;
  app.showNew();
  return true;
}

/** What a flight needs that is like no other. */
function withDefaults({ callsign, ...values }: NewPlane, like: Plane | undefined): Partial<PlaneValues> {
  if (!like) return { pilot: usualPilot(), ...values, ...(values.plan && { plan: { rules: 'I', type: 'A320', cruise: '', ...values.plan } }) };
  // Some flights have the squawk of vehicles. A new one is better off without it.
  return like.squawk === '0000' ? { squawk: '1000', ...values } : values;
}

/** Who has most of the traffic. */
function usualPilot(): string {
  const { planes, controllers } = app.scenarios.traffic!;
  const count = Map.groupBy(planes.map((p) => p.pilot).filter((name) => name !== ''), (name) => name);
  return [...count].sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? controllers.find((c) => c.owner !== 'ALL')?.owner ?? '';
}

export const canRenew = (p: Plane): boolean => isTrafficKnown() && procedureOf(p) !== undefined;

/** Makes each of them another flight over the same SID or STAR, and one that suits the same stand. */
export const renew = (planes: readonly Plane[]): void => setPlanes(planes.filter(canRenew), 'Change flight', renewed);

function renewed(p: Plane): NewPlane {
  const role = roleOf(p) === 'departure' ? 'departure' : 'arrival';
  const procedure = procedureOf(p)!;
  const refused = [{ callsign: p.callsign, airport: otherEnd(p, role) }];
  const proposal = proposalFor(role, { ...NEW_FLIGHT, refused }, procedure, procedure.runway, parkedAt(p)?.piece)!;
  const { altitude, route, request } = p;
  return { ...proposedValues(proposal, role, p), ...(altitude > proposal.cruise && upTo(proposal.cruise, { altitude, route, request })) };
}
