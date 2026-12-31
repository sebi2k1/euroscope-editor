import type { LineId } from '../../../core/files/linedoc.ts';
import { Cell } from '../../parts/buttons.tsx';
import { Entry, type EntryProps } from '../../parts/Entry.tsx';
import { removeLine } from '../../traffic/setup.ts';

/** A field in a list, without a word in front. It is never emptied: the cross behind it removes the line. */
export const Inline = ({ onCommit, ...entry }: EntryProps) => <Entry stays {...entry} onCommit={(text) => text.trim() !== '' && onCommit(text)} />;

export const Remove = ({ line, what }: { line: LineId; what: string }) => <Cell icon="close" name={`Remove ${what}`} onClick={() => removeLine(line, what)} />;
