/** Something that follows the pointer while its button is held. */
export interface Drag {
  readonly cursor: string;
  /** `isFree` goes without snapping. */
  move(x: number, y: number, isFree: boolean): void;
  /** The button is let go there. */
  drop(): void;
}

export interface Click {
  x: number;
  y: number;
  /** In milliseconds. */
  time: number;
  isFree: boolean;
  /** Adds to what is there instead of taking its place. */
  isMore: boolean;
}

/** What the pointer does on the map with a tool. A mode shows what it is doing through the `Transient` it was made with. */
export interface Mode {
  readonly cursor: string;
  hover(x: number, y: number, isFree: boolean): void;
  click(click: Click): void;
  doubleClick?(x: number, y: number): void;
  /** Takes hold of what is there. Undefined if there is nothing, so that the map moves. `isAlone` leaves behind what hangs on it. */
  grab?(x: number, y: number, isMore: boolean, isAlone: boolean): Drag | undefined;
  /** Completes what is being drawn. */
  finish?(): void;
  /** Takes the last step back. False if there is none. */
  takeBack?(): boolean;
  /** Gives up what is being drawn. False if there is nothing. */
  giveUp?(): boolean;
}
