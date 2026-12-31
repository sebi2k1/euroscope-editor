import type { ComponentChildren } from 'preact';
import { useId } from 'preact/hooks';
import { Entry, type EntryProps } from './Entry.tsx';
import { tip } from './tip.tsx';

interface TextProps extends EntryProps {
  /** The short word in front of the field. */
  caption: string;
  /** A line more for the tooltip. */
  more?: string;
  /** Makes it a field for a number with this unit. */
  unit?: string;
  children?: ComponentChildren;
}

/** A field to type in, with a short word in front. */
export function TextField({ caption, more, unit, children, ...entry }: TextProps) {
  const id = useId();
  return (
    <div class="field">
      <label for={id} {...tip(entry.label, more)}>
        {caption}
      </label>
      <span class={unit ? 'control number' : 'control'}>
        <Entry id={id} numeric={unit !== undefined} {...entry} />
        {unit}
        {children}
      </span>
    </div>
  );
}

/** Any other control with a short word in front. */
export function Field({ caption, label, more, children }: { caption: string; label: string; more?: string; children: ComponentChildren }) {
  return (
    <div class="field">
      <span class="word" {...tip(label, more)}>
        {caption}
      </span>
      <span class="control">{children}</span>
    </div>
  );
}
