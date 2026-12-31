import type { Role } from '../../../core/scenario/role.ts';
import type { IconName } from '../../icons.tsx';

export const ROLES: Record<Role, { icon: IconName; one: string; many: string }> = {
  departure: { icon: 'departure', one: 'Departure', many: 'Departures' },
  arrival: { icon: 'arrival', one: 'Arrival', many: 'Arrivals' },
  other: { icon: 'aircraft', one: 'Aircraft', many: 'Other aircraft' },
  vehicle: { icon: 'vehicle', one: 'Vehicle', many: 'Vehicles' },
};

/** In the order of the lists. */
export const ROLE_NAMES = Object.keys(ROLES) as Role[];
