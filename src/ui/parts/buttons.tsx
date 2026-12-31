import type { ComponentChildren } from 'preact';
import { Icon, type IconName } from '../icons.tsx';
import { tip } from './tip.tsx';

interface CellProps {
  icon?: IconName;
  /** The short word under the symbol. */
  caption?: ComponentChildren;
  /** What it does in full, for the tooltip and for screen readers. */
  name: string;
  more?: string | false;
  hotkey?: string;
  on?: boolean;
  /** Why it can't be used now. It can still be reached then, so that one can read the reason. */
  off?: string | false;
  /** What it is doing at the moment. Until that is done, it can't be used again. */
  busy?: string | false;
  tone?: 'alert' | 'danger';
  badge?: number;
  badgeTone?: 'error' | 'warning';
  tab?: boolean;
  onClick: () => void;
}

/** A button like the ones in EuroScope's bar: a symbol with a short word. */
export function Cell({ icon, caption, name, more, hotkey, on, off, busy, tone, badge, badgeTone, tab, onClick }: CellProps) {
  return (
    <button
      type="button"
      class={`cell ${tone ?? ''}`}
      role={tab ? 'tab' : undefined}
      aria-label={badge ? `${name}, ${badge}` : name}
      aria-pressed={tab ? undefined : on}
      aria-selected={tab ? on : undefined}
      aria-disabled={off || busy ? true : undefined}
      aria-busy={busy ? true : undefined}
      onClick={() => !off && !busy && onClick()}
      {...tip(name, off || busy || more, hotkey)}
    >
      {icon && <Icon name={busy ? 'busy' : icon} />}
      {caption !== undefined && <span class="caption">{caption}</span>}
      {badge ? <b class={`badge ${badgeTone ?? ''}`}>{badge}</b> : null}
    </button>
  );
}

export type Choice = readonly [value: string, name: string, show: IconName | readonly IconName[] | { text: string }, more?: string];

/** A row of buttons of which one is chosen, each with symbols or a short text. */
export function Choices({ label, value, options, onChange }: { label: string; value: string | null; options: readonly Choice[]; onChange: (value: string) => void }) {
  return (
    <div class="choices" role="radiogroup" aria-label={label}>
      {options.map(([v, name, show, more]) => (
        <label key={v} {...tip(name, more)}>
          <input type="radio" name={label} aria-label={name} checked={v === value} onChange={() => onChange(v)} />
          {typeof show === 'object' && 'text' in show ? show.text : [show].flat().map((i) => <Icon key={i} name={i} />)}
        </label>
      ))}
    </div>
  );
}
