import { app } from '../app.ts';
import { drawBase, drawOverlay } from './render.ts';
import type { Now } from './transient.ts';

/** The two layers of the picture. The upper one changes with the pointer, and the lower one, which takes longer to draw, stays. */
export class Canvases {
  readonly #box: HTMLElement;
  readonly #base: HTMLCanvasElement;
  readonly #overlay: HTMLCanvasElement;
  readonly #now: () => Now;
  readonly #size: ResizeObserver;
  #frame = 0;
  #isBaseOld = true;

  constructor(box: HTMLElement, [base, overlay]: readonly [HTMLCanvasElement, HTMLCanvasElement], now: () => Now) {
    this.#box = box;
    this.#base = base;
    this.#overlay = overlay;
    this.#now = now;
    this.#size = new ResizeObserver(() => this.#fit());
    this.#size.observe(box);
    this.#fit();
  }

  dispose(): void {
    this.#size.disconnect();
    cancelAnimationFrame(this.#frame);
  }

  /** Draws the upper layer with the next frame, or both. */
  redraw(withBase: boolean): void {
    this.#isBaseOld ||= withBase;
    this.#frame ||= requestAnimationFrame(() => this.#draw());
  }

  #draw(): void {
    this.#frame = 0;
    if (this.#isBaseOld) {
      drawBase(this.#base.getContext('2d')!);
      this.#tellView();
    }
    this.#isBaseOld = false;
    drawOverlay(this.#overlay.getContext('2d')!, this.#now());
  }

  /** Lets tests find the pixel of a coordinate. */
  #tellView(): void {
    const { x, y, scale, rotation } = app.view;
    this.#box.dataset.view = [x, y, scale, rotation].join(' ');
  }

  #fit(): void {
    const { clientWidth: width, clientHeight: height } = this.#box;
    if (width === 0 || height === 0) return;
    const ratio = window.devicePixelRatio || 1;
    for (const canvas of [this.#base, this.#overlay]) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      canvas.getContext('2d')!.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    app.view.resize(width, height);
    // Not only this map: the scale at the bottom changes too.
    app.redraw();
  }
}
