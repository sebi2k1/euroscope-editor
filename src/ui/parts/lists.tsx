import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { LatLon } from '../../core/geo/coords.ts';
import { app } from '../app.ts';
import { Icon, type IconName } from '../icons.tsx';

/** Handlers that light something up on the map while its row in a list is under the pointer or has the keyboard. */
export const lights = (paths: () => (readonly LatLon[])[]) => {
  const [on, off] = [() => app.light(paths()), () => app.light([])];
  return { onPointerEnter: on, onPointerLeave: off, onFocus: on, onBlur: off };
};

/** The height of a row, as in the style sheet. */
export const ROW_PX = 24;
const [ROWS, ROWS_BEFORE] = [100, 10];

/** A long list that only draws the rows in view. */
export function Rows<T>({ items, row }: { items: readonly T[]; row: (item: T) => ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const first = Math.max(0, Math.min(Math.floor(top / ROW_PX) - ROWS_BEFORE, items.length - ROWS));
  useEffect(() => box.current?.scrollTo(0, 0), [items]);
  return (
    <div class="rows" ref={box} onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
      <ul class="list" style={{ height: `${items.length * ROW_PX}px`, paddingTop: `${first * ROW_PX}px` }}>
        {items.slice(first, first + ROWS).map(row)}
      </ul>
    </div>
  );
}

/** The first entries of a list, and how many more there are. */
export function FirstOf<T>({ items, most, row, hint = '' }: { items: readonly T[]; most: number; row: (item: T, place: number) => ComponentChildren; hint?: string }) {
  return (
    <>
      {items.slice(0, most).map(row)}
      {items.length > most && (
        <li class="more">
          + {items.length - most}
          {hint}
        </li>
      )}
    </>
  );
}

/** A part of a window with a title. It folds away with a click on it. */
export function Section({ title, icon, children, open = true, count }: { title: string; icon?: IconName; children: ComponentChildren; open?: boolean; count?: number }) {
  return (
    <details class="section" open={open}>
      <summary>
        {icon && <Icon name={icon} />}
        <span class="name">{title}</span>
        {count !== undefined && <span class="count">{count}</span>}
      </summary>
      {children}
    </details>
  );
}

/** A row that opens to show what is in it. */
export function Branch({ label, open, onToggle, head, children }: { label: string; open: boolean; onToggle: () => void; head: ComponentChildren; children: ComponentChildren }) {
  return (
    <div class="branch">
      <div class="head">
        <button type="button" class="arrow" aria-expanded={open} aria-label={`${label}, show the list`} onClick={onToggle}>
          <Icon name={open ? 'down' : 'more'} />
        </button>
        {head}
      </div>
      {open && <ul>{children}</ul>}
    </div>
  );
}

/** A box to tick for things of which some, all or none are on. */
export function Check({ label, on, of = 1, icon, count, onChange }: { label: string; on: number; of?: number; icon?: IconName; count?: number; onChange: (isOn: boolean) => void }) {
  const markSome = (box: HTMLInputElement | null) => {
    if (box) box.indeterminate = on > 0 && on < of;
  };
  return (
    <label title={label}>
      <input type="checkbox" aria-label={label} checked={on > 0 && on === of} ref={markSome} onChange={(e) => onChange(e.currentTarget.checked)} />
      {icon && <Icon name={icon} />}
      <span class="name">{label}</span>
      {count !== undefined && <span class="count">{count}</span>}
    </label>
  );
}

/** Narrows a list down to what has this text in it. */
export function Search({ label, placeholder = label, value, onInput }: { label: string; placeholder?: string; value: string; onInput: (text: string) => void }) {
  return (
    <label class="search">
      <Icon name="search" />
      <input type="search" aria-label={label} placeholder={placeholder} value={value} autoComplete="off" spellcheck={false} onInput={(e) => onInput(e.currentTarget.value)} />
    </label>
  );
}
