import { formatPosition } from '../../../core/geo/notation.ts';
import { inOrder } from '../../../core/lists.ts';
import { moveTogether, type LabelValues } from '../../../core/sector/edit.ts';
import type { Label } from '../../../core/sector/ese.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { TextField } from '../../parts/fields.tsx';
import { DeleteCell, Heading, sharedBy, Source } from '../parts.tsx';
import { ColorField } from './ColorField.tsx';
import { readPosition } from './Points.tsx';

/** Free texts of the .ese, or labels of the .sct. */
export function LabelsForm({ labels, from }: { labels: readonly Label[]; from: 'ese' | 'sct' }) {
  const { doc } = app.files[from]!;
  const [first, another] = labels;
  const set = (what: string, change: Partial<LabelValues>) => actions.setLabels(`Change ${what}`, labels, from, change);
  return (
    <>
      <Heading icon="text" title={another ? `${labels.length} texts` : first.text}>
        Free text
      </Heading>
      <div class="cells">
        <DeleteCell />
      </div>
      <div class="form">
        {!another && <TextField caption="Text" label="Text" focus value={first.text} onCommit={(text) => set('text', { text })} />}
        {from === 'ese' ? <GroupField labels={labels} onChange={(group) => set('group', { group })} /> : <ColorField value={first.color} onChange={(color) => set('colour', { color })} />}
        {!another && <PositionField label={first} from={from} />}
      </div>
      <Source doc={doc} lines={labels.map((l) => l.id)} />
    </>
  );
}

const GroupField = ({ labels, onChange }: { labels: readonly Label[]; onChange: (group: string) => void }) => (
  <TextField
    caption="Group"
    label="Group"
    more="Screens switch texts on and off by group and text"
    {...sharedBy(labels, (l) => l.group)}
    options={inOrder(app.files.ese!.model.labels.map((l) => l.group))}
    onCommit={onChange}
  />
);

function PositionField({ label, from }: { label: Label; from: 'ese' | 'sct' }) {
  const move = (text: string) => {
    const to = readPosition(text);
    if (to) app.edit('Move text', (tx) => moveTogether(tx, app.files[from]!.doc, [{ line: label.id }], to));
  };
  return <TextField caption="At" label="Position" value={formatPosition(label)} onCommit={move} />;
}
