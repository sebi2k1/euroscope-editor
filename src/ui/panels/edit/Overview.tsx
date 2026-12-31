import { useMemo, useState } from 'preact/hooks';
import { byName } from '../../../core/lists.ts';
import { purposeOf, type Label, type Piece, type Purpose } from '../../../core/sector/ese.ts';
import { pieceTitle } from '../../../core/sector/names.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { plural } from '../../format.ts';
import { Icon } from '../../icons.tsx';
import { lights, Rows, Search } from '../../parts/lists.tsx';
import { tip } from '../../parts/tip.tsx';
import { Columns, PieceRow } from './pieces.tsx';

const PURPOSES: readonly { purpose: Purpose; name: string; one: string; many: string }[] = [
  { purpose: 'taxi', name: 'Taxiway', one: 'taxiway piece', many: 'taxiway pieces' },
  { purpose: 'end', name: 'Ends at a stand or holding point', one: 'named end', many: 'named ends' },
  { purpose: 'exit', name: 'Runway exit', one: 'runway exit', many: 'runway exits' },
  { purpose: 'vehicle', name: 'Ground vehicles only', one: 'piece for vehicles', many: 'pieces for vehicles' },
];

const NONE: readonly Piece[] = [];

/** Everything of the ground network here, as a list to look through. */
export function Overview() {
  const [text, setText] = useState('');
  const [only, setOnly] = useState<Purpose | null>(null);
  const { files, layers } = app;
  const pieces = app.airports.here?.pieces ?? NONE;
  const { labels } = layers.drawing;
  const query = text.trim().toLowerCase();
  const found = useMemo(() => [...findPieces(pieces, query, only), ...(query === '' || only !== null ? [] : findLabels(labels, query))], [pieces, labels, query, only]);
  return (
    <>
      <Title pieces={pieces} />
      {pieces.length > 0 ? <Kinds pieces={pieces} only={only} onChange={setOnly} /> : <p class="hint">{files.ese ? 'No ground network here yet. Draw one with T.' : 'No .ese file is open, so there is no ground network.'}</p>}
      {(files.ese || files.sct) && <Search label="Find" placeholder="Taxiway, stand, exit or text" value={text} onInput={setText} />}
      {found.length > 0 && <Columns />}
      {found.length === 0 && query !== '' && <p class="empty">Nothing found</p>}
      <Rows items={found} row={(item) => ('kind' in item ? <PieceRow key={item.id} piece={item} /> : <LabelRow key={`l${item.id}`} label={item} />)} />
    </>
  );
}

const countOf = (pieces: readonly Piece[], purpose: Purpose): number => pieces.filter((p) => purposeOf(p) === purpose).length;

function Title({ pieces }: { pieces: readonly Piece[] }) {
  const code = app.airports.here?.code ?? app.screens.content?.groundRadar.get('GroundMode');
  const counts = PURPOSES.map(({ purpose, one, many }) => ({ count: countOf(pieces, purpose), one, many })).filter(({ count }) => count > 0);
  return (
    <header class="heading">
      <Icon name="near" />
      <h2>{code || '–'}</h2>
      <p class="sr">{counts.map(({ count, one, many }) => plural(count, one, many)).join(', ')}</p>
    </header>
  );
}

/** How many there are of each kind. A click shows only these. */
function Kinds({ pieces, only, onChange }: { pieces: readonly Piece[]; only: Purpose | null; onChange: (only: Purpose | null) => void }) {
  return (
    <div class="choices kinds" role="group" aria-label="Show only">
      {PURPOSES.map(({ purpose, name }) => {
        const count = countOf(pieces, purpose);
        const isOnly = only === purpose;
        if (count === 0) return null;
        return (
          <button key={purpose} type="button" aria-label={`${name}: ${count}`} aria-pressed={isOnly} onClick={() => onChange(isOnly ? null : purpose)} {...tip(name, isOnly ? 'Show all again' : 'Show only these')}>
            <i class={`line ${purpose}`} />
            {count}
          </button>
        );
      })}
    </div>
  );
}

/** The best matches first, so that "a1" finds A1 before BA12. Exits come after the taxiways, in the order of the file. */
function findPieces(pieces: readonly Piece[], query: string, only: Purpose | null): Piece[] {
  const found = pieces.filter((p) => (only === null || purposeOf(p) === only) && pieceTitle(p).toLowerCase().includes(query));
  const isExit = (p: Piece) => Number(p.kind === 'exit');
  const byNames = (a: Piece, b: Piece) => (a.kind === 'taxi' && b.kind === 'taxi' ? byName(a.name, b.name) || byName(a.end, b.end) : 0);
  return found.sort((a, b) => rank(a, query) - rank(b, query) || isExit(a) - isExit(b) || byNames(a, b));
}

/** 0 for a name that is just this, 1 for one that begins with it. */
function rank(piece: Piece, query: string): number {
  if (query === '') return 0;
  const names = [piece.name, piece.kind === 'taxi' ? piece.end : ''].map((name) => name.toLowerCase());
  return names.includes(query) ? 0 : names.some((name) => name.startsWith(query)) ? 1 : 2;
}

const findLabels = (labels: readonly Label[], query: string): Label[] => labels.filter((l) => l.text.toLowerCase().includes(query));

function LabelRow({ label }: { label: Label }) {
  const show = () => {
    app.select({ kind: 'labels', from: app.files.sourceOf(label), ids: [label.id] });
    actions.zoomTo([label]);
  };
  return (
    <li>
      <button type="button" onClick={show} {...lights(() => [[label]])}>
        <span>
          <Icon name="text" />
          {label.text}
        </span>
        <span class="wide">{label.group}</span>
      </button>
    </li>
  );
}
