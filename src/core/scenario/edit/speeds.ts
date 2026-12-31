import { EditError, type Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import type { Performance, Phase, Row } from '../performance.ts';
import type { Scenario } from '../scenario.ts';
import { isBlank } from './owners.ts';
import { addSetup } from './setup.ts';
import { filledWord, setFields } from './values.ts';

/** How fast a type flies: a `PERFAC` line with its name, and then one `PERFLINE` for each level. */

const PHASES = ['climb', 'cruise', 'descent'] as const;
/** The fields of a `PERFLINE` with the first speed in knots, and with the first Mach number. */
const [KNOTS, MACH] = [2, 5];

/**
 * Changes how fast a type flies at one level. `rows` is how it flies until now. If that isn't from the scenario, all
 * of it is written there, so that the other levels stay as they are.
 */
export function setSpeed(tx: Tx, doc: LineDoc, s: Scenario, type: string, rows: Performance, level: number, phase: Phase, speed: number): void {
  if (speed < 0 && level === rows[0].level) throw new EditError('The lowest level needs knots. The landing speed comes from there.');
  // Of two blocks, the later one counts.
  const [, ...levels] = s.performance.has(type) ? blocksOf(doc, type).at(-1)! : [];
  const line = levels.find((id) => Number(doc.text(id).split(':')[1]) === level);
  if (line === undefined) return addSetup(tx, doc, 'PERF', ['', ...blockText(type, rows.map((r) => (r.level === level ? { ...r, [phase]: speed } : r)))]);
  const column = PHASES.indexOf(phase);
  setFields(tx, doc, line, [[KNOTS + column, knotsText(speed)], [MACH + column, machText(speed)]]);
}

/** Takes the speeds of a type out of the scenario, so that it flies as usual. */
export function dropSpeeds(tx: Tx, doc: LineDoc, type: string): void {
  for (const block of blocksOf(doc, type)) {
    const { ids } = doc.sections[0];
    const [above, below] = [ids[doc.indexInSection(block[0]) - 1], ids[doc.indexInSection(block[block.length - 1]) + 1]];
    // The empty line that came with it goes, too.
    const isApart = isBlank(doc, above) && (below === undefined || isBlank(doc, below) || !doc.isOriginal(above));
    tx.remove(doc, isApart ? [above, ...block] : block);
  }
}

function blocksOf(doc: LineDoc, type: string): LineId[][] {
  const blocks: LineId[][] = [];
  let block: LineId[] | undefined;
  for (const id of doc.order()) {
    const [kind, name = ''] = doc.text(id).split(':').map((v) => v.trim());
    if (kind === 'PERFLINE') block?.push(id);
    if (kind !== 'PERFAC') continue;
    block = name.toUpperCase() === type ? [id] : undefined;
    if (block) blocks.push(block);
  }
  return blocks;
}

const blockText = (type: string, rows: Performance): string[] => [`PERFAC:${filledWord(type, 'A type')}`, ...rows.map(levelText)];

const levelText = (r: Row): string =>
  ['PERFLINE', String(r.level).padStart(3, '0'), ...PHASES.map((p) => knotsText(r[p])), ...PHASES.map((p) => machText(r[p])), r.up, r.down].join(':');

const knotsText = (speed: number): string => String(Math.max(speed, 0));
const machText = (speed: number): string => (speed < 0 ? String(-speed).padStart(3, '0') : '0');
