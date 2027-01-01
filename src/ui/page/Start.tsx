import * as actions from '../actions.ts';
import { canSaveInPlace, isPreview } from '../disk/browser.ts';
import { pickFiles, pickFolder, pickFolderToRead } from '../disk/choose.ts';
import { example } from '../example.ts';
import { Icon } from '../icons.tsx';
import { Cell } from '../parts/buttons.tsx';
import { tip } from '../parts/tip.tsx';

/** Too small for the windows, and without a mouse. */
const isPhone = matchMedia('(pointer: coarse) and (max-width: 599px), (pointer: coarse) and (max-height: 599px)').matches;

/** What the page shows before anything is open. */
export const Start = () => (
  <section class="start">
    <header class="title">
      <h2>EuroScope editor</h2>
    </header>
    {isPhone ? <NeedsDesktop /> : <Choices />}
  </section>
);

const NeedsDesktop = () => (
  <p class="desktop">
    <Icon name="screen" /> <span>Needs a desktop browser. Open this page on a computer, in Chrome or Edge.</span>
  </p>
);

function Choices() {
  const off = isPreview && 'Not in a preview';
  return (
    <>
      <div class="cells">
        <Cell icon="open" caption="Package folder" name="Open a package folder" more="With the .ese, .sct, .asr and .prf files, and scenarios" off={off} onClick={() => void actions.openWith(pickFolder)} />
        <Cell icon="file" caption="Files" name="Open single files" off={off} onClick={() => void actions.openWith(pickFiles)} />
        <Cell icon="near" caption="Example" name="Try the example airport" onClick={() => void actions.openWith(example)} />
      </div>
      {isPreview ? (
        <p>
          <Icon name="info" /> <span>Preview only. To open files, download this page and open it in Chrome or Edge.</span>
        </p>
      ) : (
        <p>
          <Icon name="lock" /> <span>Your files stay on this computer. You can also drop them here.</span>
        </p>
      )}
      {!isPreview && canSaveInPlace() && <Protected />}
    </>
  );
}

const Protected = () => (
  <p>
    <Icon name="info" />
    <span>
      Package in AppData? Browsers can’t save there. Open a copy, or{' '}
      <button type="button" class="link" onClick={() => void actions.openWith(pickFolderToRead)} {...tip('Open it read-only', 'Changes are downloaded. The browser asks about an “upload”, but the files stay here.')}>
        open it read-only
      </button>
      .
    </span>
  </p>
);
