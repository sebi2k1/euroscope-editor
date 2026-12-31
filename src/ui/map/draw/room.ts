/** A part of the screen, from its upper left corner. */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

const isOverlapping = (a: Area, b: Area): boolean => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** The room for texts on the map, so that none covers another. */
export class Room {
  readonly #taken: Area[] = [];

  isFree(area: Area): boolean {
    return !this.#taken.some((other) => isOverlapping(area, other));
  }

  take(area: Area): void {
    this.#taken.push(area);
  }

  /** False if something else is there. */
  tryToTake(area: Area): boolean {
    const isFree = this.isFree(area);
    if (isFree) this.take(area);
    return isFree;
  }
}

export const areaAround = ([x, y]: readonly [number, number], w: number, h: number): Area => ({ x: x - w / 2, y: y - h / 2, w, h });
