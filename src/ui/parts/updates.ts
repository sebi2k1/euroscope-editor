import { useLayoutEffect, useState } from 'preact/hooks';

/** Draws a component again whenever there is something new. `listen` gives back the function that ends it. */
export function useUpdates(listen: (update: () => void) => () => void): void {
  const [, setCount] = useState(0);
  // Before other effects, because these already change things.
  useLayoutEffect(() => listen(() => setCount((n) => n + 1)), []);
}
