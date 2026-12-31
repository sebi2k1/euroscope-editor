import type { LineDoc } from '../../core/files/linedoc.ts';

/** Keeps results until something that they rest on is another one. */
export class Cache {
  readonly #kept = new Map<string, { basis: readonly unknown[]; value: unknown }>();

  get<T>(name: string, basis: readonly unknown[], make: () => T): T {
    const before = this.#kept.get(name);
    if (before && isSame(before.basis, basis)) return before.value as T;
    const value = make();
    this.#kept.set(name, { basis, value });
    return value;
  }
}

const isSame = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((item, i) => item === b[i]);

type WithDoc = { readonly doc: LineDoc };

/** Another text after every change to a file, or to these sections of it. No two files ever have the same. */
export function revisionOf(file: WithDoc | null, ...sections: string[]): string {
  const counted = file?.doc.sections.filter((s) => sections.length === 0 || sections.includes(s.name)) ?? [];
  return counted.map((s) => s.rev).join();
}

/** Makes a function that reads a file once, and again only after a change. */
export function onceForEachRevision<T>(read: (doc: LineDoc) => T): (file: WithDoc) => T {
  const results = new WeakMap<LineDoc, { revision: string; value: T }>();
  return (file) => {
    const revision = revisionOf(file);
    const before = results.get(file.doc);
    if (before?.revision === revision) return before.value;
    const value = read(file.doc);
    results.set(file.doc, { revision, value });
    return value;
  };
}
