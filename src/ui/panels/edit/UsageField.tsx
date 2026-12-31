import { Choices, type Choice } from '../../parts/buttons.tsx';
import { Field } from '../../parts/fields.tsx';

const USAGE: readonly Choice[] = [
  ['1', 'Aircraft', 'aircraft', 'Usage flag 1'],
  ['2', 'Ground vehicles', 'vehicle', 'Usage flag 2'],
  ['3', 'Aircraft and vehicles', ['aircraft', 'vehicle'], 'Usage flag 3'],
  ['', 'No usage flag', { text: '–' }, 'Taken as open to everyone'],
];

type Usage = number | null | 'same';

/** The usage flag. Values other than the usual ones are kept and shown as they are. */
export function UsageField<T extends Usage>({ value, onChange, mixed, first = [] }: { value: T; onChange: (flag: T) => void; mixed?: boolean; first?: readonly Choice[] }) {
  const now = value === null ? '' : String(value);
  const usual = [...first, ...USAGE];
  const isUsual = mixed || usual.some(([v]) => v === now);
  const options = isUsual ? usual : [...usual, [now, `Usage flag ${now}`, { text: now }] as const];
  const flagOf = (text: string) => (text === '' ? null : text === 'same' ? text : Number(text)) as T;
  return (
    <Field caption="Use" label="Who may use it" more={mixed ? 'The pieces differ' : undefined}>
      <Choices label="Who may use it" value={mixed ? null : now} options={options} onChange={(v) => onChange(flagOf(v))} />
    </Field>
  );
}
