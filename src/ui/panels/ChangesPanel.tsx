import type { HunkResult, Outcome } from '../../core/files/apply.ts';
import type { Hunk, Row } from '../../core/files/diff.ts';
import type { LineDoc } from '../../core/files/linedoc.ts';
import * as actions from '../actions.ts';
import { app, type ApplyReport } from '../app.ts';
import { canSaveInPlace } from '../disk/browser.ts';
import { savesInPlace } from '../disk/choose.ts';
import { LOCKED } from '../disk/found.ts';
import { Icon } from '../icons.tsx';
import { Cell } from '../parts/buttons.tsx';
import { FirstOf } from '../parts/lists.tsx';
import { tip } from '../parts/tip.tsx';
import type { OpenFile } from '../state/files.ts';

const [MOST_HUNKS, MOST_ROWS, MOST_RESULTS] = [150, 40, 60];

/** What has changed since the files were opened, and the ways to take it along. */
export function ChangesPanel() {
  const files = app.files.all.filter((file) => file.fresh || app.files.hunksOf(file).length > 0);
  return (
    <>
      <div class="cells">
        <SaveCell />
        <Cell
          icon="export"
          caption="Export"
          name="Export just the changes"
          more="As a patch file, for the next AeroNav package"
          off={files.every((f) => f.fresh) && 'Nothing to export'}
          onClick={() => actions.exportChanges()}
        />
        <Cell icon="apply" caption="Apply" name="Apply exported changes" more="From a patch file to the files that are open" onClick={() => void actions.chooseChanges()} />
        <Cell icon="compare" caption="Compare" name="Compare with original files" more="Exports all that differs from them, also what you saved on earlier days" onClick={() => void actions.compareWithOriginals()} />
      </div>
      {files.some((f) => f.locked) && (
        <p class="note">
          <Icon name="lock" /> <span>{LOCKED}</span>
        </p>
      )}
      {files.length > 0 && !canSaveInPlace() && <p class="hint">This browser can only download. Chrome and Edge save in place.</p>}
      {app.report && <Report reports={app.report} />}
      {files.length === 0 && !app.report && (
        <>
          <p class="empty">No changes yet</p>
          <p class="hint">Before a new AeroNav package: Export. Then open the new files and Apply.</p>
        </>
      )}
      {files.map((file) => (
        <FileChanges key={file.path} file={file} />
      ))}
    </>
  );
}

function SaveCell() {
  const { unsaved } = app.files;
  const isDownload = unsaved.some((f) => !savesInPlace(f));
  return (
    <Cell
      icon={isDownload ? 'download' : 'save'}
      caption={isDownload ? 'Download' : 'Save'}
      name={isDownload ? 'Download changed files' : 'Save changed files'}
      more="Every other line stays as it was, byte for byte"
      tone={unsaved.length > 0 ? 'alert' : undefined}
      off={unsaved.length === 0 && 'Nothing to save'}
      onClick={() => void actions.save()}
    />
  );
}

function FileChanges({ file }: { file: OpenFile }) {
  const hunks = app.files.hunksOf(file);
  const isUnsaved = app.files.isChanged(file);
  const inPlace = savesInPlace(file);
  return (
    <details class="section" open>
      <summary title={file.path}>
        <Icon name="file" />
        <span class="name">{file.name}</span>
        <span class={isUnsaved ? 'state changed' : 'state'}>{isUnsaved ? 'not saved' : inPlace ? 'saved' : 'downloaded'}</span>
        <span class="count">{hunks.length}</span>
      </summary>
      <div class="cells small">
        <Cell icon={inPlace ? 'save' : 'download'} name={inPlace ? 'Save' : 'Download'} more={file.name} off={!isUnsaved && inPlace && 'Saved'} onClick={() => void actions.save([file])} />
        {!file.fresh && <Cell icon="export" name="Export these" more={`Only the changes of ${file.name}`} onClick={() => actions.exportChanges([file])} />}
      </div>
      <ul>
        <FirstOf items={hunks} most={MOST_HUNKS} row={(hunk) => <HunkView key={`${hunk.newStart} ${hunk.oldStart} ${hunk.rows.length}`} file={file} hunk={hunk} />} />
      </ul>
    </details>
  );
}

function HunkView({ file, hunk }: { file: OpenFile; hunk: Hunk }) {
  const { rows, newStart, heading } = hunk;
  return (
    <li class="hunk">
      <button type="button" onClick={() => actions.showLine(file, lineToShow(rows))} {...tip('Show on the map')}>
        <span class="line-no">{newStart}</span>
        <span class="name">{heading || 'Change'}</span>
        <Icon name="target" />
      </button>
      <pre>
        {rows.slice(0, MOST_ROWS).map((row) => (
          <DiffRow key={`${row.kind}${row.id}`} doc={file.doc} row={row} />
        ))}
        {rows.length > MOST_ROWS && <div>… {rows.length - MOST_ROWS} more</div>}
      </pre>
    </li>
  );
}

/** A new line, or else one that is still there. */
const lineToShow = (rows: readonly Row[]) => (rows.find((r) => r.kind === '+') ?? rows.find((r) => r.kind === ' ') ?? rows[0]).id;

const DiffRow = ({ doc, row: { kind, id } }: { doc: LineDoc; row: Row }) => (
  <div class={{ '+': 'plus', '-': 'minus', ' ': undefined }[kind]}>
    {kind}
    {kind === '-' ? doc.originalText(id) : doc.text(id)}
  </div>
);

const OUTCOMES: Record<Outcome, string> = {
  applied: 'Applied',
  'already there': 'Already there',
  'not found': 'Left out: these lines are different now',
  ambiguous: 'Left out: fits in several places',
};

const isLeftOut = ({ outcome }: HunkResult): boolean => outcome === 'not found' || outcome === 'ambiguous';

function Report({ reports }: { reports: readonly ApplyReport[] }) {
  const all = reports.flatMap((r) => r.results);
  const applied = all.filter((r) => r.outcome === 'applied').length;
  const leftOut = all.filter(isLeftOut).length;
  const there = all.length - applied - leftOut;
  const dismiss = () => {
    app.report = null;
    app.changed();
  };
  return (
    <section class="report" aria-live="polite">
      <header class={leftOut > 0 ? 'warn' : 'good'}>
        <Icon name={leftOut > 0 ? 'warning' : 'checks'} />
        <h3>
          {applied} of {all.length} changes applied
        </h3>
        <Cell icon="close" name="Close this list" onClick={dismiss} />
      </header>
      {there + leftOut > 0 && <p>{[there > 0 && `${there} already there`, leftOut > 0 && `${leftOut} left out`].filter(Boolean).join(', ')}</p>}
      {reports.map((report) => (
        <Results key={report.patch.path} report={report} />
      ))}
    </section>
  );
}

/** What was left out or was there already comes first. */
const Results = ({ report: { patch, file, results } }: { report: ApplyReport }) => (
  <div>
    {file === null && <p>No open file matches {patch.name || 'this patch'}.</p>}
    <ul class="findings">
      {results
        .toSorted((a, b) => Number(a.outcome === 'applied') - Number(b.outcome === 'applied'))
        .slice(0, MOST_RESULTS)
        .map((result, i) => (
          <li key={i}>
            <button type="button" class="finding" disabled={!file || result.line === undefined} onClick={() => actions.showLine(file!, result.line!)}>
              <strong>{result.hunk.heading || 'Change'}</strong> <span class={isLeftOut(result) ? 'bad' : 'good'}>{OUTCOMES[result.outcome]}</span>
            </button>
          </li>
        ))}
    </ul>
  </div>
);
