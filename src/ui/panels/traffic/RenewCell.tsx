import type { Plane } from '../../../core/scenario/scenario.ts';
import { Cell } from '../../parts/buttons.tsx';
import { canRenew, renew } from '../../traffic/adding.ts';

export function RenewCell({ planes }: { planes: readonly Plane[] }) {
  if (!planes.some(canRenew)) return null;
  const name = planes.length > 1 ? 'Make them other flights' : 'Make it another flight';
  return <Cell icon="dice" caption="Other" name={name} more="Another callsign, type, airport and route for the same SID or STAR" onClick={() => renew(planes)} />;
}
