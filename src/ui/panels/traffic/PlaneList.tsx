import { byName } from '../../../core/lists.ts';
import { typeOf, type Plane } from '../../../core/scenario/scenario.ts';
import * as actions from '../../actions.ts';
import { lights } from '../../parts/lists.tsx';
import { lightsOf, roleOf, wayName } from '../../traffic/planes.ts';
import { toggle } from '../../traffic/selection.ts';

/** Aircraft in the order in which they appear. */
export const PlaneList = ({ planes }: { planes: readonly Plane[] }) => (
  <ul class="list planes">
    {planes
      .toSorted((a, b) => a.start - b.start || byName(a.callsign, b.callsign))
      .map((p) => (
        <PlaneRow key={p.id} plane={p} />
      ))}
  </ul>
);

function PlaneRow({ plane: p }: { plane: Plane }) {
  const role = roleOf(p);
  return (
    <li>
      <button type="button" onClick={(e) => (e.shiftKey || e.ctrlKey || e.metaKey ? toggle(p) : actions.showPlane(p))} {...lights(() => lightsOf(p))}>
        <span class={role}>{p.callsign}</span>
        <span>{p.start}′</span>
        <span>{typeOf(p)}</span>
        <span>{wayName(p)}</span>
        <span>{role === 'arrival' ? p.plan?.from : p.plan?.to}</span>
      </button>
    </li>
  );
}
