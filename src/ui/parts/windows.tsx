import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { app } from '../app.ts';
import { Icon } from '../icons.tsx';
import { tip } from './tip.tsx';

interface WindowProps {
  side: 'left' | 'right';
  label: string;
  /** Small buttons in the title bar, or the tabs that take its place. */
  tools: ComponentChildren;
  title?: string;
  children: ComponentChildren;
}

/** A window at the side of the map. Rolled up, only its title bar stays and the map gets the room. */
export function Window({ side, label, tools, title, children }: WindowProps) {
  const isRolled = app.rolled[side];
  const roll = () => {
    app.rolled[side] = !isRolled;
    app.changed();
  };
  return (
    <aside class={`window ${side}${isRolled ? ' rolled' : ''}`} aria-label={label}>
      <header class="title">
        {tools}
        {title && <h2>{title}</h2>}
        <button type="button" class="roll" aria-label={`${isRolled ? 'Open' : 'Roll up'} ${label}`} aria-expanded={!isRolled} onClick={roll} {...tip(isRolled ? 'Open' : 'Roll up')}>
          <Icon name={isRolled ? 'down' : 'up'} />
        </button>
      </header>
      {!isRolled && children}
    </aside>
  );
}

/** A window in front of everything else. Escape closes it as well. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const onCancel = (e: Event) => {
    e.preventDefault();
    onClose();
  };
  return (
    <dialog ref={dialog} onCancel={onCancel}>
      <header class="title">
        <h2>{title}</h2>
        <button type="button" class="roll" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      {children}
    </dialog>
  );
}
