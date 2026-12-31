import type { ComponentChildren } from 'preact';
import type { LineDoc, LineId } from '../../core/files/linedoc.ts';
import type { Purpose } from '../../core/sector/ese.ts';
import * as actions from '../actions.ts';
import { app } from '../app.ts';
import { pickFolder } from '../disk/choose.ts';
import { baseName } from '../disk/found.ts';
import { Icon, type IconName } from '../icons.tsx';
import { Cell } from '../parts/buttons.tsx';
import { FirstOf, Section } from '../parts/lists.tsx';

/** The title of what a window is about, with its symbol or its line on the map. */
export function Heading({ icon, line, title, children }: { icon?: IconName; line?: Purpose; title: string; children: ComponentChildren }) {
  return (
    <header class="heading">
      {line && <i class={`line ${line}`} />}
      {icon && <Icon name={icon} />}
      <h2>{title}</h2>
      <p>{children}</p>
    </header>
  );
}

/** The lines of the file behind the selected object, so that nothing about the format stays hidden. */
export function Source({ doc, lines }: { doc: LineDoc; lines: readonly LineId[] }) {
  if (lines.length === 0) return null;
  const row = (id: LineId) => (
    <li key={id} class={!doc.isOriginal(id) ? 'new' : doc.isEdited(id) ? 'edited' : undefined}>
      <span class="line-no">{doc.lineNumber(id)}</span>
      <code>{doc.text(id)}</code>
    </li>
  );
  return (
    <Section title={baseName(doc.name)} icon="file">
      <ol class="source">
        <FirstOf items={lines} most={200} row={row} />
      </ol>
    </Section>
  );
}

/** Holds back what can't be used before the ground layout that a scenario was made for is open. */
export function NeedsLayout({ children }: { children: ComponentChildren }) {
  if (app.scenarios.missingLayout === null) return children;
  return (
    <>
      <MissingLayout />
      <fieldset disabled>{children}</fieldset>
    </>
  );
}

export function MissingLayout() {
  const code = app.scenarios.missingLayout;
  if (code === null) return null;
  return (
    <p class="note warn">
      <Icon name="lock" />
      <span>Needs the ground layout of {code}</span>
      <Cell icon="open" caption="Open" name="Open a package folder" more={`With the .ese and .sct files that have ${code}`} onClick={() => void actions.openWith(pickFolder)} />
    </p>
  );
}

export const DeleteCell = ({ name = 'Delete' }: { name?: string }) => <Cell icon="delete" caption="Delete" name={name} hotkey="Del" tone="danger" onClick={actions.deleteSelected} />;

/** For a field: the value that several objects have in common. Without one, the field is empty. */
export function sharedBy<T>(items: readonly T[], valueOf: (item: T) => string, different = 'Different'): { value: string; placeholder?: string } {
  const [value, ...others] = new Set(items.map(valueOf));
  return others.length === 0 ? { value } : { value: '', placeholder: different };
}
