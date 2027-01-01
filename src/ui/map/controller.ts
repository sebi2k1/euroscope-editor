import { app } from '../app.ts';
import { player } from '../player.ts';
import { Canvases } from './canvases.ts';
import type { Point } from './draw/canvas.ts';
import { dragMap } from './modes/drags.ts';
import type { Drag, Mode } from './modes/mode.ts';
import { modeFor, type ModeName } from './modes/mode-for.ts';
import { Pinch } from './pinch.ts';
import { Transient } from './transient.ts';

/** A press that moves further than this is a drag and no click. */
const CLICK_PX = 4;

interface Press {
  from: Point;
  drag: Drag;
  isDragging: boolean;
}

/** Turns what the pointer and the wheel do on the map into what the tool in use makes of it, and keeps the picture up to date. */
export class Controller {
  readonly #box: HTMLElement;
  readonly #canvases: Canvases;
  readonly #transient = new Transient(() => this.#canvases.redraw(false));
  readonly #pinch = new Pinch();
  readonly #stop = new AbortController();
  #modeName: ModeName = 'select';
  #mode: Mode = modeFor('select', this.#transient);
  #press: Press | null = null;
  #isHeld = false;

  constructor(box: HTMLElement, canvases: readonly [HTMLCanvasElement, HTMLCanvasElement]) {
    this.#box = box;
    this.#canvases = new Canvases(box, canvases, () => this.#transient.now);
    this.#listen('pointerdown', (e) => this.#pointerDown(e));
    this.#listen('pointermove', (e) => this.#pointerMove(e));
    this.#listen('pointerup', (e) => this.#pointerUp(e));
    this.#listen('pointercancel', (e) => this.#pointerCancel(e));
    this.#listen('pointerleave', () => this.#leave());
    this.#listen('dblclick', (e) => this.#mode.doubleClick?.(...this.#pointOf(e)));
    this.#listen('wheel', (e) => this.#wheel(e));
    // The right button moves the map, as in EuroScope.
    this.#listen('contextmenu', (e) => e.preventDefault());
    this.#until(app.onChange(() => this.#transient.set({ hover: null })));
    this.#until(app.onDraw(() => this.#refresh()));
    this.#until(player.onTick(() => this.#canvases.redraw(false)));
  }

  dispose(): void {
    this.#stop.abort();
    this.#canvases.dispose();
  }

  #listen<K extends keyof HTMLElementEventMap>(type: K, react: (e: HTMLElementEventMap[K]) => void): void {
    const listener = (e: HTMLElementEventMap[K]) => {
      react(e);
      this.#setCursor();
    };
    this.#box.addEventListener(type, listener, { signal: this.#stop.signal, passive: false });
  }

  #until(end: () => void): void {
    this.#stop.signal.addEventListener('abort', end);
  }

  #refresh(): void {
    const name = app.route.picking ? 'picking' : app.tool;
    if (name !== this.#modeName) this.#begin(name);
    this.#canvases.redraw(true);
  }

  #begin(name: ModeName): void {
    this.#modeName = name;
    this.#press = null;
    this.#transient.clear();
    app.pointer.set({ drawing: 0 });
    this.#mode = modeFor(name, this.#transient);
    this.#setCursor();
  }

  #setCursor(): void {
    this.#box.style.cursor = this.#press?.isDragging ? this.#press.drag.cursor : this.#isHeld ? 'grab' : this.#mode.cursor;
  }

  #pointOf(e: MouseEvent): Point {
    const { left, top } = this.#box.getBoundingClientRect();
    return [e.clientX - left, e.clientY - top];
  }

  #pointerDown(e: PointerEvent): void {
    const at = this.#pointOf(e);
    this.#box.focus({ preventScroll: true });
    if (e.pointerType === 'touch') this.#pinch.put(e.pointerId, at);
    if (this.#pinch.isActive) return void this.#release();
    this.#capture(e.pointerId);
    this.#press = { from: at, drag: this.#dragAt(at, e), isDragging: false };
  }

  /** Synthetic events have no pointer to capture. */
  #capture(pointer: number): void {
    try {
      this.#box.setPointerCapture(pointer);
    } catch {}
  }

  #dragAt(at: Point, e: PointerEvent): Drag {
    const isForMode = e.button === 0 && !this.#isHeld;
    return (isForMode && this.#mode.grab?.(...at, e.shiftKey, e.altKey)) || dragMap(...at);
  }

  #pointerMove(e: PointerEvent): void {
    const at = this.#pointOf(e);
    this.#pinch.move(e.pointerId, at);
    if (this.#pinch.isActive) return;
    if (!this.#press) return this.#mode.hover(...at, isFree(e));
    const { from, drag } = this.#press;
    this.#press.isDragging ||= Math.hypot(at[0] - from[0], at[1] - from[1]) > CLICK_PX;
    if (this.#press.isDragging) drag.move(...at, isFree(e));
  }

  #pointerUp(e: PointerEvent): void {
    this.#pinch.lift(e.pointerId);
    const press = this.#release();
    const [x, y] = this.#pointOf(e);
    if (press?.isDragging) press.drag.drop();
    else if (press && e.button === 0) this.#mode.click({ x, y, time: e.timeStamp, isFree: isFree(e), isMore: e.shiftKey });
    else if (press && e.button === 2) this.#rightClick();
  }

  #pointerCancel(e: PointerEvent): void {
    this.#pinch.lift(e.pointerId);
    this.#release();
  }

  /** Ends what is being dragged. Only its caller knows whether it is dropped. */
  #release(): Press | null {
    const press = this.#press;
    this.#press = null;
    // With other tools only the map can be dragged, and what is drawn stays.
    if (press?.isDragging && this.#modeName === 'select') this.#transient.clear();
    return press;
  }

  #leave(): void {
    if (this.#press) return;
    this.#transient.set({ hover: null, snap: null, cursor: null, plane: null });
    app.pointer.set({ at: null, hover: '' });
  }

  /** Finishes what is being drawn, or puts the tool away. */
  #rightClick(): void {
    if (app.pointer.drawing > 0) this.finish();
    else if (app.tool !== 'select') app.setTool('select');
  }

  #wheel(e: WheelEvent): void {
    e.preventDefault();
    const [x, y] = this.#pointOf(e);
    const pixels = e.deltaY * (e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 33 : 1);
    app.view.zoomAt(x, y, Math.exp(-pixels / (e.ctrlKey ? 120 : 420)));
    app.redraw();
    // The place under the pointer is the same, but something else can be near enough now.
    if (!this.#press) this.#mode.hover(x, y, false);
  }

  get hasKeyboard(): boolean {
    return document.activeElement === this.#box;
  }

  /** While it is held, every drag moves the map. */
  hold(isHeld: boolean): void {
    this.#isHeld = isHeld;
    this.#setCursor();
  }

  finish(): void {
    this.#mode.finish?.();
  }

  /** Takes back the last point. False if none is drawn. */
  takeBack(): boolean {
    return this.#mode.takeBack?.() ?? false;
  }

  /** Gives up what is being dragged or drawn. False if there is nothing. */
  giveUp(): boolean {
    const isDragging = this.#release() !== null;
    this.#setCursor();
    return isDragging || (this.#mode.giveUp?.() ?? false);
  }
}

const isFree = (e: MouseEvent): boolean => e.ctrlKey || e.metaKey;
