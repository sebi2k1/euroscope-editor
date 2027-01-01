import { landsOn, type Plane } from '../../core/scenario/scenario.ts';
import type { Taxi } from '../../core/sector/ese.ts';
import type { Procedure } from '../../core/sector/procedures.ts';
import type { ArrivalRoute } from '../../core/traffic/arrival-routes.ts';
import { similarDeparture } from '../../core/traffic/departures.ts';
import { nextCallsign as nextFree, nextStart } from '../../core/traffic/next.ts';
import type { FlightRole, Proposal } from '../../core/traffic/proposals.ts';
import { app } from '../app.ts';
import type { FlightDraft } from '../state/drafts.ts';
import { isPoint } from './airport.ts';
import { departureRunways } from './departures.ts';
import { kept } from './kept.ts';
import { callsigns, hasLanded, inbound, onGround, roleOf } from './planes.ts';
import { fitAt, isTrafficKnown, proposalFor } from './proposals.ts';
import { wayKey, waysIn } from './ways.ts';

/** What the tools for new traffic will add, by what is filled in so far. */

export function draftRunway(): string | undefined {
  const { runway } = app.drafts.departure;
  const all = departureRunways();
  return all.includes(runway) ? runway : all[0];
}
export const draftSid = (): Procedure | undefined => app.scenarios.procedures.sids.find((p) => p.id === app.drafts.departure.sid && p.runway === draftRunway());
export const draftWay = (): ArrivalRoute | undefined => waysIn().find((w) => wayKey(w) === app.drafts.arrival.way) ?? waysIn()[0];

const wishedIn = ({ wishes, refused }: FlightDraft): string => `${Object.values(wishes).join()} ${refused.length}`;

/** At a stand it is the same flight as anywhere else, unless that one doesn't suit the stand. Undefined if too little is known here. */
export function newDeparture(leadIn: Taxi | undefined): Proposal | undefined {
  const anywhere = departureFor(undefined);
  const fit = anywhere && leadIn && fitAt(leadIn, anywhere);
  return fit && fit.misfit > 0 ? departureFor(leadIn) : anywhere && { ...anywhere, fit };
}

function departureFor(leadIn: Taxi | undefined): Proposal | undefined {
  const { departure } = app.drafts;
  const [runway, sid] = [draftRunway() ?? '', draftSid()];
  return kept(`new departure ${runway} ${sid?.id} ${wishedIn(departure)} ${leadIn?.id}`, () => proposalFor('departure', departure, sid, runway, leadIn));
}

/** Undefined if too little is known here. */
export function newArrival(): Proposal | undefined {
  const { arrival } = app.drafts;
  const way = draftWay();
  return way && kept(`new arrival ${wayKey(way)} ${wishedIn(arrival)}`, () => proposalFor('arrival', arrival, way.star ?? entryOf(way), way.runway, undefined));
}

/** The first point of a way that has no STAR, for a flight plan that leads there. */
function entryOf({ runway, route }: ArrivalRoute): Procedure | undefined {
  const name = route.map((r) => r.name).find(isPoint);
  return name === undefined ? undefined : { id: -1, kind: 'STAR', airport: app.scenarios.home!, runway, name, points: [name] };
}

/** Those that a new flight can be like. A proposed one flies by instrument rules, and visual traffic says nothing about it. */
const examples = (role: FlightRole): Plane[] => app.scenarios.traffic!.planes.filter((p) => roleOf(p) === role && (!isTrafficKnown() || p.plan?.rules === 'I'));

/** The flight that a new departure is like, in all that isn't said otherwise. */
export const likeDeparture = (proposal: Proposal | undefined): Plane | undefined =>
  similarDeparture(examples('departure'), draftSid() ?? proposal?.procedure, app.scenarios.procedures.sids);

/** The flight that a new arrival is like: one on the same way, or else to the same runway, or else any. */
export function likeArrival(landed: boolean): Plane | undefined {
  const way = draftWay();
  const all = examples('arrival');
  const same = all.filter((p) => (landed ? hasLanded(p) : !onGround(p)));
  const ways = landed ? [] : all.filter((p) => way?.flights.includes(p));
  const [here, any] = [same, all].map((list) => list.filter((p) => landsOn(p.route) === way?.runway));
  return [ways, here, same, any, all].find((list) => list.length > 0)?.at(-1);
}

export const nextCallsign = (like: Plane | undefined): string => nextFree(like?.callsign ?? 'NEW0', callsigns());
/** The minute for one more arrival that lands there. */
export const nextArrival = (runway: string | undefined): number => nextStart(inbound().filter((p) => landsOn(p.route) === runway));
