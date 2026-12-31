import type { Plane } from '../../../core/scenario/scenario.ts';
import { plural } from '../../format.ts';
import { TextField } from '../../parts/fields.tsx';
import { setOwner, setPlanes, shift } from '../../traffic/edits.ts';
import { pseudoPilots, roleOf } from '../../traffic/planes.ts';
import { DeleteCell, Heading, sharedBy } from '../parts.tsx';
import { PlaneList } from './PlaneList.tsx';
import { RenewCell } from './RenewCell.tsx';
import { ROLE_NAMES, ROLES } from './roles.ts';
import { Variation } from './Speeds.tsx';

/** What several aircraft have in common. */
export function ManyPlanes({ planes }: { planes: readonly Plane[] }) {
  const pilots = pseudoPilots();
  return (
    <>
      <Heading icon="aircraft" title={`${planes.length} aircraft`}>
        {countsOf(planes)}
      </Heading>
      <div class="cells">
        <RenewCell planes={planes} />
        <DeleteCell name="Delete all" />
      </div>
      <div class="form">
        <TextField caption="Later" label="Start this much later" more="Or earlier, with a minus" unit="min" value="" placeholder="+0" onCommit={(text) => shift(planes, text)} />
        <TextField caption="Pilot" label="First pseudo pilot" options={pilots} {...sharedBy(planes, (p) => p.pilot)} onCommit={(pilot) => pilot && setPlanes(planes, 'Change pseudo pilot', { pilot })} />
        <TextField caption="Seen by" label="Pseudo pilots who see them" options={['ALL', ...pilots]} {...sharedBy(planes, (p) => p.owner)} onCommit={(owner) => owner && setOwner(planes, owner)} />
        <div class="pair">
          <TextField caption="Taxi" label="Taxi speed" unit="kt" {...sharedBy(planes, (p) => p.taxi)} onCommit={(taxi) => taxi && setPlanes(planes, 'Change taxi speed', { taxi })} />
          <Variation planes={planes} {...sharedBy(planes, (p) => String(p.variation ?? ''))} />
        </div>
      </div>
      <PlaneList planes={planes} />
    </>
  );
}

function countsOf(planes: readonly Plane[]): string {
  const groups = Map.groupBy(planes, roleOf);
  const counts = ROLE_NAMES.flatMap((role) => (groups.has(role) ? plural(groups.get(role)!.length, ROLES[role].one, ROLES[role].many) : []));
  return counts.join(' · ').toLowerCase();
}
