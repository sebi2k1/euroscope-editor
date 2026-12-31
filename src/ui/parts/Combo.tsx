import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { app } from '../app.ts';
import { Icon } from '../icons.tsx';
import type { Attributes, Draft, EntryProps, InputRef } from './Entry.tsx';
import { lights, ROW_PX } from './lists.tsx';

interface ComboProps extends Pick<EntryProps, 'note' | 'where'> {
  input: InputRef;
  draft: Draft;
  attributes: Attributes;
  options: readonly string[];
}

/** A field with a list to choose from. */
export function Combo({ input, draft, attributes, options, note, where }: ComboProps) {
  const id = useId();
  /** What the open list is narrowed down to. */
  const [sought, setSought] = useState<string | null>(null);
  const hadFocus = useRef(false);
  const shown = sought === null ? [] : matching(options, sought);
  const at = shown.indexOf(draft.text);

  const open = () => {
    input.current?.focus();
    input.current?.select();
    setSought('');
  };
  const step = (by: number) => {
    if (sought === null) return setSought('');
    const next = shown[at < 0 && by < 0 ? shown.length - 1 : at + by];
    if (next !== undefined) draft.type(next);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (by === undefined) {
      if (e.key === 'Enter') setSought(null);
      return attributes.onKeyDown(e);
    }
    e.preventDefault();
    step(by);
  };
  const onClick = ({ currentTarget: { selectionStart, selectionEnd } }: { currentTarget: HTMLInputElement }) => {
    // The first click means the whole of it, so that typing begins anew. The next ones place the cursor.
    if (!hadFocus.current && selectionStart === selectionEnd) open();
    else if (sought === null) setSought('');
  };
  return (
    <span class="entry">
      <input
        {...attributes}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown.length > 0}
        aria-controls={shown.length > 0 ? id : undefined}
        aria-activedescendant={at >= 0 ? `${id}-${at}` : undefined}
        onInput={(e) => {
          attributes.onInput(e);
          setSought(e.currentTarget.value);
        }}
        onBlur={() => {
          setSought(null);
          attributes.onBlur();
        }}
        onKeyDown={onKeyDown}
        onMouseDown={() => (hadFocus.current = document.activeElement === input.current)}
        onClick={onClick}
      />
      <button type="button" tabIndex={-1} aria-hidden="true" onMouseDown={(e) => e.preventDefault()} onClick={() => (sought === null ? open() : setSought(null))}>
        <Icon name="down" />
      </button>
      {shown.length > 0 && <Options id={id} field={input.current!} all={options} shown={shown} at={at} narrowed={sought!} note={note} where={where} onTake={draft.leaveWith} />}
    </span>
  );
}

/** Those that begin with it, and then those that have it elsewhere. */
function matching(options: readonly string[], text: string): readonly string[] {
  const wanted = text.trim().toLowerCase();
  if (wanted === '') return options;
  const places = options.map((o) => o.toLowerCase().indexOf(wanted));
  return [...options.filter((_, i) => places[i] === 0), ...options.filter((_, i) => places[i] > 0)];
}

interface OptionsProps extends Pick<EntryProps, 'note' | 'where'> {
  id: string;
  field: HTMLElement;
  all: readonly string[];
  shown: readonly string[];
  /** The place of the chosen one. */
  at: number;
  narrowed: string;
  onTake: (option: string) => void;
}

/**
 * The list under a field. The browser's own begins as a white window, and closes and opens again with every key.
 * This one belongs to the page. It stays where it is with the same width, and only gets shorter while one types.
 */
function Options({ id, field, all, shown, at, narrowed, note, where, onTake }: OptionsProps) {
  const box = useRef<HTMLUListElement>(null);
  const wasDrawn = useRef(false);
  useLayoutEffect(() => {
    const letGo = attach(box.current!, field, all.length);
    return () => {
      letGo();
      if (where) app.light([]);
    };
  }, []);
  useLayoutEffect(() => {
    const row = box.current!.children[at] as HTMLElement | undefined;
    scrollTo(box.current!, row, wasDrawn.current);
    wasDrawn.current = true;
    if (where) app.light(row ? where(shown[at]) : []);
  }, [at, narrowed]);
  const longest = Math.max(...all.map((o) => o.length + (note?.(o).length ?? 0)));
  return (
    // The field keeps the keyboard, also while the list is scrolled with the mouse.
    <ul ref={box} id={id} class="options" role="listbox" popover="manual" style={{ '--longest': longest }} onMouseDown={(e) => e.preventDefault()}>
      {shown.map((o, i) => (
        <li key={o} id={`${id}-${i}`} role="option" aria-selected={i === at} onClick={() => onTake(o)} {...(where && lights(() => where(o)))}>
          {o}
          {note && <span>{note(o)}</span>}
        </li>
      ))}
    </ul>
  );
}

const TALLEST_PX = 13 * ROW_PX;

/** Shows the list, and keeps it at its field when something moves. Gives back the function that ends it. */
function attach(list: HTMLElement, field: HTMLElement, count: number): () => void {
  const place = () => putUnder(field, list, Math.min(TALLEST_PX, count * ROW_PX));
  list.showPopover();
  place();
  const stop = new AbortController();
  addEventListener('scroll', (e) => e.target !== list && place(), { capture: true, passive: true, signal: stop.signal });
  addEventListener('resize', place, { signal: stop.signal });
  return () => stop.abort();
}

/** Below the field, or above it if there is more room. `height` is that of the whole list, however narrowed down it is. */
function putUnder(field: HTMLElement, list: HTMLElement, height: number): void {
  const { left, top, bottom, width } = field.getBoundingClientRect();
  const below = innerHeight - bottom;
  const isAbove = below < height && top > below;
  list.style.minWidth = `${width}px`;
  list.style.maxHeight = `${Math.min(TALLEST_PX, (isAbove ? top : below) - 4)}px`;
  list.style.left = `${Math.max(4, Math.min(left, innerWidth - list.offsetWidth - 4))}px`;
  list.style.top = isAbove ? 'auto' : `${bottom}px`;
  list.style.bottom = isAbove ? `${innerHeight - top}px` : 'auto';
}

/** Begins with the row in the middle, and then scrolls no more than it has to. */
function scrollTo(list: HTMLElement, row: HTMLElement | undefined, wasDrawn: boolean): void {
  if (!row) list.scrollTop = 0;
  else if (!wasDrawn) list.scrollTop = row.offsetTop - (list.clientHeight - ROW_PX) / 2;
  else list.scrollTop = Math.min(row.offsetTop, Math.max(list.scrollTop, row.offsetTop + ROW_PX - list.clientHeight));
}
