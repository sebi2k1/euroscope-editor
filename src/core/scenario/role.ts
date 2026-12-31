import { isOnGround, isVehicle, landsOn, runwayIn, type Plane, type Scenario } from './scenario.ts';

export type Role = 'departure' | 'arrival' | 'vehicle' | 'other';

/** What an aircraft does at the airport that the scenario is about. */
export function roleOf(p: Plane, s: Scenario, home: string | undefined): Role {
  if (isVehicle(p)) return 'vehicle';
  return isOnGround(p, s) ? roleOnGround(p, home) : roleInAir(p, home);
}

function roleOnGround(p: Plane, home: string | undefined): Role {
  const comes = p.plan?.to === home;
  const isBack = comes && landsOn(p.route) !== null && !hasPointsAhead(p);
  if (p.plan?.from === home && !isBack) return 'departure';
  return comes ? 'arrival' : 'other';
}

function roleInAir({ plan, route }: Plane, home: string | undefined): Role {
  const isLeaving = plan?.from === home && landsOn(route) === null;
  return plan?.to === home && !isLeaving ? 'arrival' : 'other';
}

/** Whether an arrival is down. With points still to fly to, it stands at the airport that it comes from. */
export const hasLanded = (p: Plane, s: Scenario): boolean => isOnGround(p, s) && !hasPointsAhead(p);

/** Whether it flies to anything else than its landing. */
const hasPointsAhead = ({ route }: Plane): boolean => route?.some((r) => runwayIn(r.name) === null) ?? false;
