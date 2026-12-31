import * as actions from '../actions.ts';
import { app } from '../app.ts';
import { savesInPlace } from '../disk/choose.ts';
import { withoutEnding } from '../disk/found.ts';
import { Cell } from '../parts/buttons.tsx';
import { tip } from '../parts/tip.tsx';
import type { OpenFile } from '../state/files.ts';
import { TOOLS } from '../tools.ts';
import { OpenMenu } from './OpenMenu.tsx';
import { AirportPicker, ProfilePicker, ScenarioPicker, ScreenPicker } from './pickers.tsx';

/** The bar at the top, as EuroScope has one. */
export const Bar = () => (
  <header class="bar">
    <h1 class="sr">EuroScope editor</h1>
    <OpenMenu />
    <span class="files">
      <FileName kind="ESE" file={app.files.ese} />
      <FileName kind="SCT" file={app.files.sct} />
    </span>
    <ProfilePicker />
    <AirportPicker />
    <ScreenPicker />
    <ScenarioPicker />
    <Tools />
    <Cell icon="fit" caption="Fit" name="Fit the whole airport" more={app.mode === 'traffic' && 'Again: all traffic'} hotkey="F" onClick={actions.fit} />
    <span class="grow" />
    <History />
    <Save />
    <Cell icon="keys" caption="Keys" name="Mouse and keys" hotkey="?" onClick={() => app.showHelp(true)} />
  </header>
);

function FileName({ kind, file }: { kind: string; file: OpenFile | null }) {
  const isChanged = file !== null && app.files.isChanged(file);
  return (
    <span class={file ? (isChanged ? 'changed' : '') : 'none'} {...tip(file?.path ?? `No .${kind.toLowerCase()} file`, isChanged && 'Not saved')}>
      <b>{kind}</b> {file ? shortened(withoutEnding(file.name)) : '–'}
      {isChanged && ' *'}
    </span>
  );
}

/** Names of sector files are long, and what tells them apart is at the end. */
const shortened = (name: string): string => (name.length > 18 ? `${name.slice(0, 5)}…${name.slice(-11)}` : name);

const Tools = () => (
  <div class="tools" role="toolbar" aria-label="Tools">
    {TOOLS[app.mode].map(({ tool, icon, caption, name, more, key }) => {
      const lacking = app.lacks(tool);
      return <Cell key={tool} icon={icon} caption={caption} name={name} more={more} hotkey={key} on={app.tool === tool} off={lacking && `Needs ${lacking}`} onClick={() => actions.useTool(tool)} />;
    })}
  </div>
);

function History() {
  const { undoLabel, redoLabel } = app.files.history;
  return (
    <>
      <Cell icon="undo" caption="Undo" name="Undo" more={undoLabel} hotkey="Ctrl Z" off={!undoLabel && 'Nothing to undo'} onClick={() => app.undo()} />
      <Cell icon="redo" caption="Redo" name="Redo" more={redoLabel} hotkey="Ctrl Y" off={!redoLabel && 'Nothing to redo'} onClick={() => app.redo()} />
    </>
  );
}

function Save() {
  const { unsaved } = app.files;
  const isDownload = unsaved.some((f) => !savesInPlace(f));
  const name = isDownload ? 'Download' : 'Save';
  return (
    <Cell
      icon={isDownload ? 'download' : 'save'}
      caption={name}
      name={name}
      more={unsaved.map((f) => f.name).join(', ')}
      hotkey="Ctrl S"
      tone={unsaved.length > 0 ? 'alert' : undefined}
      off={unsaved.length === 0 && 'Nothing to save'}
      onClick={() => void actions.save()}
    />
  );
}
