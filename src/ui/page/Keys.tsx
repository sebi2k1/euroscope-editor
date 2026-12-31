import { app } from '../app.ts';
import { Dialog } from '../parts/windows.tsx';
import { TOOLS, type ToolInfo } from '../tools.ts';

type Row = readonly [keys: string, what: string];

const keysOf = (tools: readonly ToolInfo[]): Row[] => tools.map(({ key, name }) => [key, name]);

const KEYS: readonly (readonly [title: string, rows: readonly Row[]])[] = [
  [
    'Mouse',
    [
      ['Click', 'Select. Again: what lies below'],
      ['Shift + click', 'Add or take away'],
      ['Shift + drag', 'Select all pieces in a frame'],
      ['Drag a point', 'Move it, with all pieces that meet there'],
      ['Alt + drag', 'Take one piece off a junction'],
      ['Ctrl + drag', 'Move without snapping'],
      ['Double click', 'Add a point, or select a whole chain of lines'],
      ['Right click', 'Finish drawing'],
      ['Right drag', 'Move the map, with any tool'],
      ['Wheel', 'Zoom'],
    ],
  ],
  [
    'Ground',
    [
      ...keysOf(TOOLS.ground),
      ['Enter', 'Finish drawing'],
      ['Backspace', 'Take the last point back'],
      ['Del', 'Delete the marked point, or the selection'],
      ['Esc', 'Cancel, let go'],
    ],
  ],
  [
    'Scenarios',
    [
      ...keysOf(TOOLS.traffic),
      ['P', 'Play the scenario, or stop it'],
      ['Drag an aircraft', 'Move it to a stand, or along its way'],
      ['Drag its dot', 'Turn it'],
      ['Shift + drag', 'Select all aircraft in a frame'],
      ['F  F', 'All traffic'],
    ],
  ],
  [
    'View',
    [
      ['F', 'Whole airport'],
      ['Ctrl + Home', 'The screen’s own view'],
      ['F7', 'Next screen of this airport'],
      ['F1 + 1 … 9', 'Screens of the profile. Without F1 too'],
      ['O', 'OpenStreetMap on or off'],
      ['+  −  arrows', 'Zoom and move'],
      ['Ctrl + Z / Y', 'Undo, redo'],
      ['Ctrl + S', 'Save'],
      ['?', 'This list'],
    ],
  ],
];

const MANUAL = 'https://github.com/sebi2k1/euroscope-editor/blob/main/docs/manual.md';

/** The list of what the mouse and the keys do. */
export const Keys = () => (
  <Dialog title="Mouse and keys" onClose={() => app.showHelp(false)}>
    <div class="keys">
      {KEYS.map(([title, rows]) => (
        <section key={title}>
          <h3>{title}</h3>
          <dl>
            {rows.map(([keys, what]) => (
              <div key={keys}>
                <dt>{keys}</dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
    <p>
      <a class="link" href={MANUAL} target="_blank" rel="noreferrer noopener">
        Manual with pictures
      </a>
    </p>
  </Dialog>
);
