import type { LineDoc } from '../files/linedoc.ts';
import type { Finding } from '../findings.ts';
import type { SctModel } from './sct-model.ts';
import type { BadLine } from './section.ts';

/** Checks of what the .sct file draws. */
export const checkMap = (sct: SctModel): Finding[] => [...checkLines(sct.doc, sct.bad), ...checkColors(sct), ...checkRegions(sct)];

/** One finding per section and reason, because a file can repeat the same slip thousands of times. */
export function checkLines(doc: LineDoc, bad: readonly BadLine[]): Finding[] {
  const sectionOf = ({ line }: BadLine) => doc.sections[doc.sectionOf(line)].name;
  const groups = Map.groupBy(bad, (b) => `${sectionOf(b)}|${b.why}`);
  return [...groups.values()].map((lines) => {
    const [{ line, why }] = lines;
    const section = sectionOf(lines[0]) && `[${sectionOf(lines[0])}] `;
    const count = lines.length === 1 ? `line ${doc.lineNumber(line)}` : `${lines.length} lines, first ${doc.lineNumber(line)}`;
    return { rule: 'line', text: `${section}${count}: ${why}`, doc, line };
  });
}

function checkColors(sct: SctModel): Finding[] {
  const uses = Map.groupBy([...sct.regions, ...sct.segments('GEO'), ...sct.labels], (item) => item.color);
  const unknown = [...uses].filter(([name]) => name !== '' && sct.color(name) === undefined);
  return unknown.map(([name, items]) => {
    const [{ id: line }] = items;
    const where = `${items.length} ${items.length === 1 ? 'line' : 'lines'}, first line ${sct.doc.lineNumber(line)}`;
    return { rule: 'color', text: `“${name}” on ${where}`, doc: sct.doc, line };
  });
}

const checkRegions = ({ doc, regions }: SctModel): Finding[] =>
  regions.filter((r) => r.pts.length < 3).map((r) => ({ rule: 'area', text: `${r.name}, line ${doc.lineNumber(r.id)}`, doc, line: r.id, at: r.pts[0] }));
