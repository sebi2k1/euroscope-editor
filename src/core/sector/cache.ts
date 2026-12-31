import type { LineDoc } from '../files/linedoc.ts';
import { hasOffsets, NO_SHIFT, shiftAt } from './offset.ts';
import type { Parsed, Parser } from './section.ts';

/** Parses the sections of a file on demand and keeps the results until something that they depend on changes. */
export class ParsedFile {
  readonly doc: LineDoc;
  #kept = new Map<string, { state: string; value: unknown }>();

  constructor(doc: LineDoc) {
    this.doc = doc;
  }

  /** What all sections of this name hold together. `needs` names other sections that the parser takes something from. */
  all<T>(name: string, parse: Parser<T>, needs: readonly string[] = []): Parsed<T> {
    return this.keep(name, this.stateOf([name, ...needs]), () => {
      const parts = this.doc.sections.flatMap((s, index) => (s.name === name ? [this.#section(index, parse, needs)] : []));
      return { items: parts.flatMap((p) => p.items), bad: parts.flatMap((p) => p.bad) };
    });
  }

  #section<T>(index: number, parse: Parser<T>, needs: readonly string[]): Parsed<T> {
    const section = this.doc.sections[index];
    const shift = this.#isShifted ? shiftAt(this.doc, section.ids[0]) : NO_SHIFT;
    return this.keep(`section ${index}`, `${section.rev} ${this.stateOf(needs)}`, () => parse(this.doc, section, shift));
  }

  /** Makes a value anew only if the state has changed since the last time. */
  keep<T>(name: string, state: string, make: () => T): T {
    const before = this.#kept.get(name);
    if (before?.state === state) return before.value as T;
    const value = make();
    this.#kept.set(name, { state, value });
    return value;
  }

  /** Another text after every change to the file. */
  get state(): string {
    return this.doc.sections.map((s) => s.rev).join();
  }

  /** Another text after every change to one of these sections. */
  stateOf(names: readonly string[]): string {
    // An OFFSET line also counts for the sections after its own.
    if (this.#isShifted) return this.state;
    return this.doc.sections.flatMap((s) => (names.includes(s.name) ? [s.rev] : [])).join();
  }

  get #isShifted(): boolean {
    return this.keep('is shifted', this.state, () => hasOffsets(this.doc));
  }
}
