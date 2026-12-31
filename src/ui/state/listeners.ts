/** Functions that want to know when something has happened. */
export class Listeners {
  readonly #all = new Set<() => void>();

  /** Gives back the function that ends it. */
  add(fn: () => void): () => void {
    this.#all.add(fn);
    return () => this.#all.delete(fn);
  }

  call(): void {
    for (const fn of this.#all) fn();
  }
}
