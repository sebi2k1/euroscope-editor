/**
 * Every edit of scenario files that the app can make, as changes to lines. Values are replaced inside their line. A line
 * that an aircraft doesn't have yet is added where EuroScope would write it.
 */
export { MOST_VARIATION, setPlane, type PlaneValues } from './edit/plane.ts';
export { planeLines } from './edit/plane-lines.ts';
export * from './edit/planes.ts';
export * from './edit/setup.ts';
export * from './edit/speeds.ts';
