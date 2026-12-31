import * as actions from '../actions.ts';
import { app } from '../app.ts';
import { canSaveInPlace, isPreview } from '../disk/browser.ts';
import { pickFiles, pickFolder, pickFolderToRead } from '../disk/choose.ts';
import { example } from '../example.ts';
import { Icon, type IconName } from '../icons.tsx';
import { tip } from '../parts/tip.tsx';

const MOST_OTHERS = 12;

export function OpenMenu() {
  const { code } = app.airports;
  const { others } = app.files;
  return (
    <div class="menu">
      <button type="button" class="cell" aria-label="Open" popovertarget="open-menu" {...tip('Open files')}>
        <Icon name="open" />
        <span class="caption">Open</span>
      </button>
      <div id="open-menu" popover="auto">
        {!isPreview && <Item icon="open" name="Package folder…" onClick={() => actions.openWith(pickFolder)} />}
        {!isPreview && canSaveInPlace() && (
          <Item icon="lock" name="Package folder, read-only…" more="For folders the browser protects, like AppData. Changes are downloaded." onClick={() => actions.openWith(pickFolderToRead)} />
        )}
        {!isPreview && <Item icon="file" name="Single files…" onClick={() => actions.openWith(pickFiles)} />}
        <Item icon="near" name="Example airport" onClick={() => actions.openWith(example)} />
        {code && <Item icon="add" name="New scenario" more={`For ${code}, without traffic`} onClick={actions.newScenario} />}
        {others.length > 0 && <p>Also in this folder</p>}
        {others.slice(0, MOST_OTHERS).map((other) => (
          <Item key={other.path} icon="file" name={other.path} onClick={() => actions.openWith(() => [other])} />
        ))}
      </div>
    </div>
  );
}

/** Also closes the menu. Escape and a click elsewhere do so by themselves. */
const Item = ({ icon, name, more, onClick }: { icon: IconName; name: string; more?: string; onClick: () => unknown }) => (
  <button type="button" popovertarget="open-menu" onClick={() => void onClick()} {...(more && tip(name, more))}>
    <Icon name={icon} />
    {name}
  </button>
);
