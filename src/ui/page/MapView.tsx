import { useEffect, useRef } from 'preact/hooks';
import { listenToKeys } from '../keyboard.ts';
import { Controller } from '../map/controller.ts';

/** The map. Preact only makes its elements, and the controller does the rest. */
export function MapView() {
  const box = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const controller = new Controller(box.current!, [base.current!, overlay.current!]);
    const stopKeys = listenToKeys(controller);
    return () => {
      stopKeys();
      controller.dispose();
    };
  }, []);
  return (
    <div class="map" ref={box} tabIndex={0} role="application" aria-label="Airport map. The window on the right lists the same objects.">
      <canvas ref={base} />
      <canvas ref={overlay} />
    </div>
  );
}
