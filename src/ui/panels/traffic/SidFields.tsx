import { useEffect, useState } from 'preact/hooks';
import { exitOf, type Procedure } from '../../../core/sector/procedures.ts';
import { Choices } from '../../parts/buttons.tsx';
import { Field } from '../../parts/fields.tsx';
import { departureRunways, sidsOf, stemOf, twinOf } from '../../traffic/departures.ts';

interface SidProps {
  value: Procedure | undefined;
  /** Takes the first SID of a runway that has none to the same point. Without this, the choice stays open. */
  any?: boolean;
  onChange: (sid: Procedure) => void;
}

/** Runway and SID. Another runway brings the SID to the same point. */
export function SidField({ value, any, onChange }: SidProps) {
  /** The runway whose SIDs show, until one of them is chosen. */
  const [open, setOpen] = useState<string>();
  useEffect(() => setOpen(undefined), [value?.id]);
  const runways = departureRunways();
  if (runways.length === 0) return null;
  const runway = open ?? value?.runway ?? runways[0];
  const choose = (next: string) => {
    const sid = twinOf(value, next) ?? (any ? sidsOf(next)[0] : undefined);
    setOpen(sid ? undefined : next);
    if (sid) onChange(sid);
  };
  return (
    <>
      <RunwayField value={runway} onChange={choose} />
      <SidList runway={runway} value={value} other={value?.runway === runway ? undefined : '–'} onChange={(sid) => sid && onChange(sid)} />
    </>
  );
}

interface OpenSidProps {
  runway: string;
  value: Procedure | undefined;
  /** The one that a flight without a choice will take. */
  suited: Procedure | undefined;
  onChange: (runway: string, sid: Procedure | undefined) => void;
}

/** Runway and SID of a flight that can still take any SID. */
export function OpenSidField({ runway, value, suited, onChange }: OpenSidProps) {
  if (runway === '') return null;
  return (
    <>
      <RunwayField value={runway} onChange={(next) => onChange(next, twinOf(value, next))} />
      <SidList runway={runway} value={value} other={suited && !value ? `Any · ${suited.name}` : 'Any'} onChange={(sid) => onChange(runway, sid)} />
    </>
  );
}

const RunwayField = ({ value, onChange }: { value: string; onChange: (runway: string) => void }) => (
  <Field caption="Runway" label="Runway">
    <Choices label="Runway" value={value} options={departureRunways().map((r) => [r, `Runway ${r}`, { text: r }] as const)} onChange={onChange} />
  </Field>
);

interface ListProps {
  runway: string;
  value: Procedure | undefined;
  /** Stands for no SID of the list. */
  other: string | undefined;
  onChange: (sid: Procedure | undefined) => void;
}

function SidList({ runway, value, other, onChange }: ListProps) {
  const sids = sidsOf(runway);
  const isListed = value?.runway === runway;
  return (
    <Field caption="SID" label="SID" more="From the .ese file. The routes change with it.">
      <select aria-label="SID" value={isListed ? String(value.id) : ''} onChange={(e) => onChange(sids.find((s) => String(s.id) === e.currentTarget.value))}>
        {other !== undefined && (
          <option value="" selected={!isListed}>
            {other}
          </option>
        )}
        {sids.map((s) => (
          <option key={s.id} value={String(s.id)} selected={s === value}>
            {exitOf(s) === stemOf(s) ? s.name : `${s.name} · ${exitOf(s)}`}
          </option>
        ))}
      </select>
    </Field>
  );
}
