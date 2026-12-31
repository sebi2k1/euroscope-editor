/**
 * Every edit of sector files that the app can make, as changes to lines. Values are replaced inside their line, so
 * spacing, comments and the notation of a coordinate stay as they were.
 */
export { blockLines, deletePieces, swapExits } from './edit/blocks.ts';
export * from './edit/colors.ts';
export * from './edit/joints.ts';
export * from './edit/labels.ts';
export * from './edit/lines.ts';
export * from './edit/piece-points.ts';
export * from './edit/pieces.ts';
export { lineEnds, moveTogether, setPosition, type Place } from './edit/positions.ts';
export * from './edit/regions.ts';
