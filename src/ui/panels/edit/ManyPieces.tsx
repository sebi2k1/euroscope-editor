import { pathLength } from '../../../core/geo/path.ts';
import type { TaxiValues } from '../../../core/sector/edit.ts';
import type { Piece, Taxi } from '../../../core/sector/ese.ts';
import { jointOf } from '../../../core/sector/network.ts';
import * as actions from '../../actions.ts';
import { metres, plural } from '../../format.ts';
import { Cell } from '../../parts/buttons.tsx';
import { TextField } from '../../parts/fields.tsx';
import { FirstOf } from '../../parts/lists.tsx';
import { DeleteCell, Heading, sharedBy } from '../parts.tsx';
import { Columns, PieceRow } from './pieces.tsx';
import { UsageField } from './UsageField.tsx';

export function ManyPieces({ pieces }: { pieces: readonly Piece[] }) {
  const taxis = pieces.filter((p) => p.kind === 'taxi');
  const canJoin = pieces.length === 2 && taxis.length === 2 && jointOf(taxis[0], taxis[1]) !== null;
  return (
    <>
      <Heading icon="network" title={plural(pieces.length, 'piece')}>
        {metres(pieces.reduce((sum, p) => sum + pathLength(p.pts), 0))}
        {taxis.length < pieces.length && ` · fields change the ${taxis.length} taxiways only`}
      </Heading>
      <div class="cells">
        <Cell icon="join" caption="Join" name="Join into one" off={!canJoin && 'Select two pieces that meet at an end'} onClick={actions.joinSelected} />
        <DeleteCell name="Delete all" />
      </div>
      {taxis.length > 0 && <Values taxis={taxis} />}
      <Columns />
      <ul class="list">
        <FirstOf items={pieces} most={100} row={(p) => <PieceRow key={p.id} piece={p} />} />
      </ul>
    </>
  );
}

function Values({ taxis }: { taxis: readonly Taxi[] }) {
  const set = (change: Partial<TaxiValues>) => actions.setTaxis(taxis, change);
  const isMixed = new Set(taxis.map((t) => t.flag)).size > 1;
  return (
    <div class="form">
      <TextField caption="Name" label="Name" {...sharedBy(taxis, (t) => t.name)} onCommit={(name) => name && set({ name })} />
      <TextField caption="Speed" label="Maximum speed (kt)" unit="kt" {...sharedBy(taxis, (t) => t.speed, '≠')} onCommit={(speed) => speed && set({ speed })} />
      <UsageField value={taxis[0].flag} mixed={isMixed} onChange={(flag) => set({ flag })} />
    </div>
  );
}
