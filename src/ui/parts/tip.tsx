import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

/** Attributes that give an element a tooltip: what it is, one line more, and the key that does the same. */
export const tip = (name: string, more?: string | false, key?: string) => ({ 'data-tip': name, 'data-more': more || undefined, 'data-key': key });

const [WAIT_MS, AGAIN_MS] = [350, 300];
const [GAP_PX, EDGE_PX] = [5, 4];

/**
 * The one tooltip of the page. It shows for what is under the pointer or has the keyboard, and never holds anything
 * that can't be done or seen without it.
 */
export function Tip() {
  const on = useTarget();
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!box.current || !on?.isConnected) return;
    // Above open menus too.
    if (!box.current.matches(':popover-open')) box.current.showPopover();
    putNextTo(on, box.current);
    on.setAttribute('aria-describedby', 'tip');
    return () => on.removeAttribute('aria-describedby');
  });
  if (!on?.isConnected || !on.dataset.tip) return null;
  const { tip: name, more, key } = on.dataset;
  return (
    <div class="tip" id="tip" role="tooltip" popover="manual" ref={box}>
      <b>{name}</b>
      {key && <kbd>{key}</kbd>}
      {more && <p>{more}</p>}
    </div>
  );
}

/** The element whose tooltip shows. */
function useTarget(): HTMLElement | null {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    const show = withWait(setTarget);
    const listen = <K extends keyof DocumentEventMap>(type: K, fn: (e: DocumentEventMap[K]) => void) =>
      document.addEventListener(type, fn, { signal: stop.signal, capture: true, passive: true });
    listen('pointerover', (e) => e.pointerType !== 'touch' && show(tippedAt(e)));
    listen('focusin', (e) => (e.target as Element).matches(':focus-visible') && show(tippedAt(e)));
    listen('pointerleave', (e) => e.target === document.documentElement && show(null));
    listen('keydown', (e) => e.key === 'Escape' && show(null));
    for (const type of ['pointerdown', 'focusout', 'scroll'] as const) listen(type, () => show(null));
    return () => stop.abort();
  }, []);
  return target;
}

/** An open list lies over what is around it. Its entries have nothing to do with the tooltip there. */
const tippedAt = ({ target }: Event): HTMLElement | null =>
  target instanceof Element && !target.closest('option, optgroup') ? target.closest<HTMLElement>('[data-tip]') : null;

/** Waits a little before it shows something. Going along a bar, the next one comes at once. */
function withWait(set: (target: HTMLElement | null) => void): (target: HTMLElement | null) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last: HTMLElement | null = null;
  let gone = -Infinity;
  return (target) => {
    if (target === last) return;
    clearTimeout(timer);
    if (last) gone = performance.now();
    last = target;
    if (target) timer = setTimeout(() => set(target), performance.now() - gone < AGAIN_MS ? 0 : WAIT_MS);
    else set(null);
  };
}

function putNextTo(on: HTMLElement, box: HTMLElement): void {
  const { offsetWidth: width, offsetHeight: height } = box;
  const [x, y] = placeFor(on, width, height);
  box.style.left = `${Math.max(EDGE_PX, Math.min(x, innerWidth - width - EDGE_PX))}px`;
  box.style.top = `${Math.max(EDGE_PX, Math.min(y, innerHeight - height - EDGE_PX))}px`;
}

/** Beside the window that the element is in, so that it covers none of it. Elsewhere below the element, or above it. */
function placeFor(on: HTMLElement, width: number, height: number): [x: number, y: number] {
  const { left, top, bottom } = on.getBoundingClientRect();
  const window = on.closest('.window')?.getBoundingClientRect();
  if (window && window.width < innerWidth / 2) return [window.left > innerWidth / 2 ? window.left - width - GAP_PX : window.right + GAP_PX, top];
  const fits = bottom + GAP_PX + height <= innerHeight - EDGE_PX;
  return [left, fits ? bottom + GAP_PX : top - height - GAP_PX];
}
