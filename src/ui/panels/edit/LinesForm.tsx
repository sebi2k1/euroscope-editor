import { distance } from '../../../core/geo/coords.ts';
import { chainOf } from '../../../core/sector/chain.ts';
import { setSegmentColor } from '../../../core/sector/edit.ts';
import type { Segment } from '../../../core/sector/sct.ts';
import { app } from '../../app.ts';
import { metres, plural } from '../../format.ts';
import { Cell } from '../../parts/buttons.tsx';
import { DeleteCell, Heading, sharedBy, Source } from '../parts.tsx';
import { ColorField } from './ColorField.tsx';

export function LinesForm({ segments }: { segments: readonly Segment[] }) {
  const { doc, model } = app.files.sct!;
  const [first, another] = segments;
  const groups = new Set(segments.map((s) => s.group));
  const selectChain = () => app.select({ kind: 'lines', ids: chainOf(first, model.segments('GEO')).map((s) => s.id) });
  const recolor = (color: string) => app.edit('Change colour', (tx) => setSegmentColor(tx, doc, segments, color, model.lookup));
  return (
    <>
      <Heading icon="line" title={groups.size === 1 ? first.group : plural(groups.size, 'group')}>
        {plural(segments.length, 'geo line')} · {metres(segments.reduce((sum, { a, b }) => sum + distance(a, b), 0))}
      </Heading>
      <div class="cells">
        <Cell
          icon="chain"
          caption="Chain"
          name="Select the whole chain"
          more="All connected lines of this group and colour. Double click does the same."
          off={another !== undefined && 'Select a single line first'}
          onClick={selectChain}
        />
        <DeleteCell />
      </div>
      <div class="form">
        <ColorField value={sharedBy(segments, (s) => s.color).value} onChange={recolor} />
      </div>
      <Source doc={doc} lines={segments.map((s) => s.id)} />
    </>
  );
}
