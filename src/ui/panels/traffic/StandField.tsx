import type { Fit, Limit } from '../../../core/traffic/stand-users.ts';
import { Icon } from '../../icons.tsx';
import { Field } from '../../parts/fields.tsx';
import { limitText } from './limits.ts';

interface StandProps {
  /** Undefined while the pointer is at none. */
  name: string | undefined;
  fit: Fit | undefined;
}

/** The stand that a new departure gets, and who it is for. */
export const StandField = ({ name, fit }: StandProps) => (
  <Field caption="Stand" label="Stand under the pointer" more="And who it is for, as GRpluginStands.txt has it">
    <span class="route">
      <b>{name ?? 'Any'}</b>
      {fit?.limits.toSorted(byImportance).map((limit) => <Asked key={limit.kind} {...limit} />)}
    </span>
  </Field>
);

/** What the flight doesn't meet comes first, and long lists come last. */
const byImportance = (a: Limit, b: Limit): number => Number(a.isMet) - Number(b.isMet) || a.items.length - b.items.length;

const Asked = (limit: Limit) => (
  <>
    {' · '}
    <span class={limit.isMet ? undefined : 'unmet'}>
      {!limit.isMet && <Icon name="warning" />}
      {limitText(limit)}
    </span>
  </>
);
