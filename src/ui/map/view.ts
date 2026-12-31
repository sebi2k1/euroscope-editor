import { metresPerDegree, type LatLon } from '../../core/geo/coords.ts';

/**
 * Where the map is and how large. World coordinates are Mercator: x is the longitude in degrees and y
 * grows towards the north at the same scale. Points are converted to screen pixels here, in full
 * precision, because a canvas rounds large numbers.
 */
const DEG = 180 / Math.PI;

export const worldY = (lat: number): number => DEG * Math.log(Math.tan(Math.PI / 4 + lat / DEG / 2));
const latOf = (y: number): number => (2 * Math.atan(Math.exp(y / DEG)) - Math.PI / 2) * DEG;

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const emptyBox = (): Box => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });

export function grow(box: Box, x: number, y: number): void {
  if (x < box.x0) box.x0 = x;
  if (x > box.x1) box.x1 = x;
  if (y < box.y0) box.y0 = y;
  if (y > box.y1) box.y1 = y;
}

export const overlaps = (a: Box, b: Box): boolean => a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;

export function boxOf(points: Iterable<LatLon>): Box {
  const box = emptyBox();
  for (const p of points) grow(box, p.lon, worldY(p.lat));
  return box;
}

const MIN_SCALE = 20;
const MAX_SCALE = 6e6;

export class View {
  /** Centre in world coordinates. */
  x = 11.7;
  y = worldY(48.3);
  /** Pixels per degree of longitude. */
  scale = 2000;
  /** Clockwise turn of the picture in degrees, as in a screen file. */
  rotation = 0;
  width = 800;
  height = 600;
  #kept: (() => void) | null = null;

  /** Shows something, and shows it again whenever the map gets another size, until someone moves the map. */
  keep(show: () => void): void {
    this.#kept = show;
    show();
  }

  get kept(): (() => void) | null {
    return this.#kept;
  }

  release(): void {
    this.#kept = null;
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.#kept?.();
  }

  get #cos(): number {
    return Math.cos(this.rotation / DEG);
  }
  get #sin(): number {
    return Math.sin(this.rotation / DEG);
  }

  /** Factors for `sx = a * x + b * y + c` and `sy = d * x + e * y + f`, for drawing loops. */
  matrix(): [number, number, number, number, number, number] {
    const c = this.#cos * this.scale;
    const s = this.#sin * this.scale;
    return [c, s, this.width / 2 - c * this.x - s * this.y, s, -c, this.height / 2 - s * this.x + c * this.y];
  }

  toScreen(p: LatLon): [number, number] {
    const [a, b, c, d, e, f] = this.matrix();
    const y = worldY(p.lat);
    return [a * p.lon + b * y + c, d * p.lon + e * y + f];
  }

  toWorld(sx: number, sy: number): [number, number] {
    const dx = (sx - this.width / 2) / this.scale;
    const dy = (sy - this.height / 2) / this.scale;
    return [this.x + dx * this.#cos + dy * this.#sin, this.y + dx * this.#sin - dy * this.#cos];
  }

  toLatLon(sx: number, sy: number): LatLon {
    const [x, y] = this.toWorld(sx, sy);
    return { lat: latOf(y), lon: x };
  }

  /** The part of the world that is visible, plus a margin in pixels. */
  box(margin = 0): Box {
    const box = emptyBox();
    for (const sx of [-margin, this.width + margin]) {
      for (const sy of [-margin, this.height + margin]) grow(box, ...this.toWorld(sx, sy));
    }
    return box;
  }

  metresPerPixel(): number {
    return metresPerDegree(latOf(this.y)).lon / this.scale;
  }

  pan(dx: number, dy: number): void {
    this.release();
    const [x, y] = this.toWorld(this.width / 2 - dx, this.height / 2 - dy);
    this.x = x;
    this.y = y;
  }

  /** Zooms while keeping the world under one pixel in place. */
  zoomAt(sx: number, sy: number, factor: number): void {
    this.release();
    const [x, y] = this.toWorld(sx, sy);
    this.scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, this.scale * factor));
    const [x2, y2] = this.toWorld(sx, sy);
    this.x += x - x2;
    this.y += y - y2;
  }

  /** Shows a box as large as it fits. `metres` is the smallest width to show. */
  fit(box: Box, padding = 60, metres = 0): void {
    if (box.x0 > box.x1) return;
    this.x = (box.x0 + box.x1) / 2;
    this.y = (box.y0 + box.y1) / 2;
    const w = box.x1 - box.x0;
    const h = box.y1 - box.y0;
    const across = Math.abs(w * this.#cos) + Math.abs(h * this.#sin);
    const up = Math.abs(w * this.#sin) + Math.abs(h * this.#cos);
    const least = metres / metresPerDegree(latOf(this.y)).lon;
    const sx = Math.max(50, this.width - 2 * padding) / Math.max(across, least, 1e-9);
    const sy = Math.max(50, this.height - 2 * padding) / Math.max(up, 1e-9);
    this.scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min(sx, sy)));
  }

  /** Shows the area a screen file stores. It is stored as if the picture weren't turned. */
  showArea(area: { lat1: number; lon1: number; lat2: number; lon2: number }, rotation: number): void {
    this.rotation = rotation;
    const box = boxOf([
      { lat: area.lat1, lon: area.lon1 },
      { lat: area.lat2, lon: area.lon2 },
    ]);
    if (box.x1 - box.x0 < 1e-7 || box.y1 - box.y0 < 1e-7) return;
    this.x = (box.x0 + box.x1) / 2;
    this.y = (box.y0 + box.y1) / 2;
    this.scale = Math.min(this.width / (box.x1 - box.x0), this.height / (box.y1 - box.y0));
  }

  /** The area to store in a screen file, the reverse of `showArea`. */
  area(): { lat1: number; lon1: number; lat2: number; lon2: number } {
    const w = this.width / 2 / this.scale;
    const h = this.height / 2 / this.scale;
    return { lat1: latOf(this.y - h), lon1: this.x - w, lat2: latOf(this.y + h), lon2: this.x + w };
  }
}
