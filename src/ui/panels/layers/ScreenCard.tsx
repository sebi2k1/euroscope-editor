import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { withoutEnding } from '../../disk/found.ts';
import { Icon } from '../../icons.tsx';
import { Cell } from '../../parts/buttons.tsx';
import { tip } from '../../parts/tip.tsx';
import type { OpenFile } from '../../state/files.ts';

/** The screen on the map, and how to write changed layers back into its file. */
export function ScreenCard({ file }: { file: OpenFile }) {
  const { drawsSector } = app.screens.contentOf(file);
  return (
    <section class="screen">
      <h3 title={file.path}>
        <Icon name={drawsSector ? 'screen' : 'radar'} />
        <span class="name">{withoutEnding(file.name)}</span>
      </h3>
      {!drawsSector && !app.files.radarMaps && <p class="hint">Its picture is in GRpluginMaps.txt, which isn’t open</p>}
      <div class="cells">
        <Cell icon="view" caption="View" name="Store this view in the screen" more="The visible part of the map and its rotation" onClick={actions.updateScreenView} />
        <Unstored file={file} />
      </div>
    </section>
  );
}

function Unstored({ file }: { file: OpenFile }) {
  const { add, remove } = app.layers.unstored;
  if (add.length + remove.length === 0) return null;
  return (
    <>
      <Cell icon="store" caption="Store" name="Store the layers in the screen" tone="alert" onClick={actions.updateScreenLayers} />
      <Cell icon="reset" caption="Reset" name="Reset to the screen file" onClick={() => actions.showScreen(file)} />
      <span class="delta" {...tip('Not in the screen file yet')}>
        {[add.length > 0 && `${add.length} on`, remove.length > 0 && `${remove.length} off`].filter(Boolean).join(', ')}
      </span>
    </>
  );
}
