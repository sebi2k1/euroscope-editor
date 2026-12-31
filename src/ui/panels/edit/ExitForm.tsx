import { pathLength } from '../../../core/geo/path.ts';
import { blockLines, type ExitValues } from '../../../core/sector/edit.ts';
import type { Exit } from '../../../core/sector/ese.ts';
import { pieceTitle } from '../../../core/sector/names.ts';
import { sideAt } from '../../../core/sector/runways.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { metres, plural } from '../../format.ts';
import { Icon } from '../../icons.tsx';
import { Cell, Choices, type Choice } from '../../parts/buttons.tsx';
import { Field, TextField } from '../../parts/fields.tsx';
import { tip } from '../../parts/tip.tsx';
import { DeleteCell, Heading, Source } from '../parts.tsx';
import { Points } from './Points.tsx';
import { ReverseCell } from './ReverseCell.tsx';

export function ExitForm({ exit, vertex }: { exit: Exit; vertex: number | null }) {
  const set = (change: Partial<ExitValues>) => actions.setExit(exit, change);
  const runways = app.airports.here?.runways.flatMap((r) => r.ends.map((e) => e.name));
  return (
    <>
      <Heading line="exit" title={pieceTitle(exit)}>
        Runway exit · {metres(pathLength(exit.pts))} · {plural(exit.pts.length, 'point')}
      </Heading>
      <div class="cells">
        <ReverseCell />
        <DeleteCell />
      </div>
      <div class="form">
        <TextField caption="Name" label="Exit name" focus value={exit.name} onCommit={(name) => set({ name })} />
        <TextField caption="Runway" label="Runway" value={exit.runway} options={runways} onCommit={(runway) => set({ runway })} />
        <SideField exit={exit} onChange={(side) => set({ side })} />
        <TextField caption="Speed" label="Maximum speed (kt)" unit="kt" value={exit.speed} onCommit={(speed) => set({ speed })} />
        <OrderField exit={exit} />
      </div>
      <Points pts={exit.pts} vertex={vertex} />
      <Source doc={app.files.ese!.doc} lines={blockLines(app.files.ese!.doc, exit.id)} />
    </>
  );
}

const SIDES: readonly Choice[] = [
  ['LEFT', 'Left', { text: 'LEFT' }],
  ['RIGHT', 'Right', { text: 'RIGHT' }],
];

/** The side as the file has it, and next to it the right one if that is wrong. */
function SideField({ exit, onChange }: { exit: Exit; onChange: (side: string) => void }) {
  const written = exit.side.toUpperCase();
  const side = sideAt(exit, app.airports.here?.runways ?? []);
  const other: Choice = [written, exit.side || 'Not given', { text: exit.side || '–' }];
  return (
    <Field caption="Side" label="Side" more="As seen when landing">
      <Choices label="Side" value={written} options={SIDES.some(([s]) => s === written) ? SIDES : [...SIDES, other]} onChange={onChange} />
      {side !== null && side !== written && (
        <button type="button" class="fix" onClick={() => onChange(side)} {...tip(`It leaves to the ${side.toLowerCase()}`)}>
          <Icon name="fix" /> {side}
        </button>
      )}
    </Field>
  );
}

function OrderField({ exit }: { exit: Exit }) {
  const all = app.airports.here?.network.exits.filter((x) => x.runway === exit.runway) ?? [];
  const place = all.findIndex((x) => x.id === exit.id);
  const [before, after] = [all[place - 1], all[place + 1]];
  return (
    <Field caption="Order" label="Order" more="EuroScope takes the first exit the aircraft can use">
      <span>
        {place + 1} of {all.length}
      </span>
      <Cell icon="up" name="Move up" off={!before && 'It is the first'} onClick={() => actions.swapExits(before, exit)} />
      <Cell icon="down" name="Move down" off={!after && 'It is the last'} onClick={() => actions.swapExits(exit, after)} />
    </Field>
  );
}
