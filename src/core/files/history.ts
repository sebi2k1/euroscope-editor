import type { LineDoc, LineId, Op } from './linedoc.ts';

interface Step {
  doc: LineDoc;
  op: Op;
}

export interface Change {
  label: string;
  steps: Step[];
}

/** Something that can't be done, with a reason for the person who tried it. */
export class EditError extends Error {}

/** Collects the steps of one edit. Every step is applied at once, so later steps see earlier ones. */
export class Tx {
  readonly steps: Step[] = [];

  #do(doc: LineDoc, op: Op): void {
    doc.apply(op);
    this.steps.push({ doc, op });
  }

  set(doc: LineDoc, id: LineId, text: string): void {
    const before = doc.text(id);
    if (before === text) return;
    doc.checkText(id, text);
    this.#do(doc, { t: 'set', id, before, after: text });
  }

  /** Puts new lines after an existing one and returns their ids. */
  insertAfter(doc: LineDoc, after: LineId, texts: string[], newlines?: string[]): LineId[] {
    return this.insertAt(doc, doc.sectionOf(after), doc.indexInSection(after) + 1, texts, newlines);
  }

  /** New lines end like the line before them, unless `newlines` says otherwise. */
  insertAt(doc: LineDoc, sec: number, at: number, texts: string[], newlines?: string[]): LineId[] {
    const newline = doc.newlineAfter(doc.sections[sec].ids[at - 1]);
    const ins = texts.map((text, i) => doc.createLine(text, sec, newlines?.[i] || newline));
    this.#do(doc, { t: 'splice', sec, at, del: [], ins });
    return ins;
  }

  /** Lines that are gone already are left out. */
  remove(doc: LineDoc, ids: Iterable<LineId>): void {
    const present = [...new Set(ids)].filter((id) => doc.indexInSection(id) >= 0);
    for (const [sec, inside] of Map.groupBy(present, (id) => doc.sectionOf(id))) {
      const runs = neighbours(inside.map((id) => doc.indexInSection(id)));
      for (const { at, length } of runs.toReversed()) {
        this.#do(doc, { t: 'splice', sec, at, del: doc.sections[sec].ids.slice(at, at + length), ins: [] });
      }
    }
  }

  /** Swaps two runs of lines, the first of which comes first. What stands between them stays where it is. */
  swap(doc: LineDoc, first: LineId[], second: LineId[]): void {
    const { sec, ids } = sharedSection(doc, first[0], second[0]);
    const [a, b] = [doc.indexInSection(first[0]), doc.indexInSection(second[0])];
    if (a < 0 || b < a + first.length) throw new Error('Internal error: the blocks to swap overlap.');
    const between = ids.slice(a + first.length, b);
    this.#do(doc, { t: 'splice', sec, at: a, del: ids.slice(a, b + second.length), ins: [...second, ...between, ...first] });
  }

  /** Moves a run of lines to right after line `after` of the same section. */
  move(doc: LineDoc, run: LineId[], after: LineId): void {
    const { sec, ids } = sharedSection(doc, run[0], after);
    const [from, to] = [doc.indexInSection(run[0]), doc.indexInSection(after)];
    if (from < 0 || to < 0 || (to >= from && to < from + run.length)) throw new Error('Internal error: can’t move these lines there.');
    if (to === from - 1) return;
    if (to < from) {
      const jumped = ids.slice(to + 1, from);
      this.#do(doc, { t: 'splice', sec, at: to + 1, del: [...jumped, ...run], ins: [...run, ...jumped] });
    } else {
      const jumped = ids.slice(from + run.length, to + 1);
      this.#do(doc, { t: 'splice', sec, at: from, del: [...run, ...jumped], ins: [...jumped, ...run] });
    }
  }

  /** Adds an empty section at the end of the file and returns its index. */
  addSection(doc: LineDoc, name: string): number {
    const { ids } = doc.sections[doc.sections.length - 1];
    const lastLine = ids[ids.length - 1];
    const newline = doc.newlineAfter(lastLine);
    if (lastLine !== undefined && doc.text(lastLine).trim() !== '') this.insertAfter(doc, lastLine, ['']);
    const header = doc.createLine(`[${name}]`, doc.sections.length, newline);
    this.#do(doc, { t: 'section', name, header });
    return doc.sections.length - 1;
  }
}

function sharedSection(doc: LineDoc, a: LineId, b: LineId): { sec: number; ids: readonly LineId[] } {
  const sec = doc.sectionOf(a);
  if (doc.sectionOf(b) !== sec) throw new Error('Internal error: these lines are in different sections.');
  return { sec, ids: doc.sections[sec].ids };
}

/** Puts positions that follow each other together. */
function neighbours(positions: number[]): { at: number; length: number }[] {
  const runs: { at: number; length: number }[] = [];
  for (const position of positions.sort((a, b) => a - b)) {
    const run = runs[runs.length - 1];
    if (run && position === run.at + run.length) run.length++;
    else runs.push({ at: position, length: 1 });
  }
  return runs;
}

/** What was done and undone, across all open files. */
export class History {
  #done: Change[] = [];
  #undone: Change[] = [];

  /** Runs an edit. If it throws, everything it did is taken back. */
  run<T>(label: string, edit: (tx: Tx) => T): T {
    const tx = new Tx();
    try {
      const result = edit(tx);
      if (tx.steps.length > 0) {
        this.#done.push({ label, steps: tx.steps });
        this.#undone = [];
      }
      return result;
    } catch (e) {
      revert(tx.steps);
      throw e;
    }
  }

  undo(): Change | undefined {
    const change = this.#done.pop();
    if (!change) return undefined;
    revert(change.steps);
    this.#undone.push(change);
    return change;
  }

  redo(): Change | undefined {
    const change = this.#undone.pop();
    if (!change) return undefined;
    for (const { doc, op } of change.steps) doc.apply(op);
    this.#done.push(change);
    return change;
  }

  /** The newest change to a file, to tell whether that state was already saved. */
  lastFor(doc: LineDoc): Change | undefined {
    return this.#done.findLast((c) => c.steps.some((s) => s.doc === doc));
  }

  get undoLabel(): string | undefined {
    return this.#done.at(-1)?.label;
  }

  get redoLabel(): string | undefined {
    return this.#undone.at(-1)?.label;
  }

  /** Forgets everything, for when a file is closed or replaced. */
  clear(): void {
    this.#done = [];
    this.#undone = [];
  }
}

function revert(steps: readonly Step[]): void {
  for (const { doc, op } of steps.toReversed()) doc.revert(op);
}
