import type { RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { LatLon } from '../../core/geo/coords.ts';
import { app } from '../app.ts';
import { Combo } from './Combo.tsx';

export interface EntryProps {
  /** Its full name, for screen readers. */
  label: string;
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  /** What can be chosen from a list. Anything else can be typed. */
  options?: readonly string[];
  /** A word more about one of them. */
  note?: (option: string) => string;
  /** Where one of them is on the map, to light it up there. */
  where?: (option: string) => (readonly LatLon[])[];
  /** Makes it a field for a long text that is still one line in the file. */
  long?: boolean;
  /** Takes the keyboard after something was drawn. */
  focus?: boolean;
}

interface OwnProps extends EntryProps {
  id?: string;
  numeric?: boolean;
  /** Keeps the keyboard on Enter, to add one after the other. */
  stays?: boolean;
}

type Input = HTMLInputElement & HTMLTextAreaElement;
export type InputRef = RefObject<Input | null>;

/** What is typed is taken over on Enter or when the field loses focus. Escape goes back to the old value. */
export function Entry(props: OwnProps) {
  const { value, onCommit, options, note, where, numeric, long, focus } = props;
  const input = useRef<Input>(null);
  const draft = useDraft(value, onCommit, input);
  useEffect(() => {
    if (focus && app.focusName) takeKeyboard(input.current!);
  });
  const attributes = attributesOf(props, draft, input);
  if (long) return <textarea {...attributes} rows={Math.min(8, Math.ceil(draft.text.length / 30) || 1)} />;
  const choices = [...new Set(options)].filter((option) => option !== '');
  if (choices.length > 0) return <Combo input={input} draft={draft} attributes={attributes} options={choices} note={note} where={where} />;
  return <input {...attributes} inputMode={numeric ? 'numeric' : undefined} />;
}

export type Attributes = ReturnType<typeof attributesOf>;

/** What all kinds of fields have in common. */
const attributesOf = ({ id, label, placeholder, stays }: OwnProps, draft: Draft, input: InputRef) => ({
  id,
  ref: input,
  'aria-label': label,
  value: draft.text,
  placeholder,
  autoComplete: 'off',
  spellcheck: false,
  onInput: (e: { currentTarget: { value: string } }) => draft.type(e.currentTarget.value),
  onBlur: draft.commit,
  onKeyDown: (e: KeyboardEvent) => press(e, draft, stays ? draft.commit : () => input.current?.blur()),
});

export interface Draft {
  text: string;
  isTyped: boolean;
  type(text: string): void;
  /** Takes over what was typed. */
  commit(): void;
  /** Gives the keyboard away with this as the new value, or with the old one. */
  leaveWith(text: string | null): void;
}

function useDraft(value: string, onCommit: (value: string) => void, input: InputRef): Draft {
  const [draft, setDraft] = useState<string | null>(null);
  /** The same, but known before the field is drawn again. */
  const next = useRef<string | null>(null);
  const change = (text: string | null) => {
    next.current = text;
    setDraft(text);
  };
  return {
    text: draft ?? value,
    isTyped: draft !== null,
    type: change,
    commit: () => {
      const text = next.current;
      change(null);
      if (text !== null && text !== value) onCommit(text);
    },
    leaveWith: (text) => {
      next.current = text;
      input.current?.blur();
    },
  };
}

function takeKeyboard(input: Input): void {
  app.focusName = false;
  input.focus();
  input.select();
}

function press(e: KeyboardEvent, draft: Draft, enter: () => void): void {
  if (e.key === 'Enter') {
    e.preventDefault();
    enter();
  } else if (e.key === 'Escape') draft.leaveWith(null);
  else if ((e.ctrlKey || e.metaKey) && /^[yz]$/i.test(e.key) && !draft.isTyped) {
    // It has the keyboard because something was drawn, and that is what is meant.
    e.preventDefault();
    if (e.shiftKey || e.key.toLowerCase() === 'y') app.redo();
    else app.undo();
  }
}
