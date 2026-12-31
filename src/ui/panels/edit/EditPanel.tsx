import type { Piece } from '../../../core/sector/ese.ts';
import { app } from '../../app.ts';
import { OsmForm } from '../osm/OsmForm.tsx';
import { ExitForm } from './ExitForm.tsx';
import { LabelsForm } from './LabelsForm.tsx';
import { LinesForm } from './LinesForm.tsx';
import { ManyPieces } from './ManyPieces.tsx';
import { Overview } from './Overview.tsx';
import { RegionForm } from './RegionForm.tsx';
import { RunwayInfo } from './RunwayInfo.tsx';
import { TaxiForm } from './TaxiForm.tsx';
import { ToolForm } from './ToolForm.tsx';

/** What the selected object says, or what the active tool will draw, or a list of everything here. */
export function EditPanel() {
  const { selected, selection, tool } = app;
  if (tool !== 'select' && tool !== 'measure') return <ToolForm tool={tool} />;
  switch (selection?.kind) {
    case 'pieces':
      return <PiecesForm pieces={selected.pieces} vertex={selection.vertex} />;
    case 'region':
      return <RegionForm key={selection.id} region={selected.region!} vertex={selection.vertex} />;
    case 'lines':
      return <LinesForm key={selection.ids[0]} segments={selected.segments} />;
    case 'labels':
      return <LabelsForm key={selection.ids[0]} labels={selected.labels} from={selection.from} />;
    case 'osm':
      return <OsmForm key={selection.ids[0]} items={selected.osm} />;
    case 'runway':
      return selected.runway ? <RunwayInfo runway={selected.runway} /> : <Overview />;
    default:
      return <Overview />;
  }
}

function PiecesForm({ pieces, vertex }: { pieces: readonly Piece[]; vertex: number | null }) {
  const [piece, another] = pieces;
  if (another) return <ManyPieces pieces={pieces} />;
  return piece.kind === 'taxi' ? <TaxiForm key={piece.id} piece={piece} vertex={vertex} /> : <ExitForm key={piece.id} exit={piece} vertex={vertex} />;
}
