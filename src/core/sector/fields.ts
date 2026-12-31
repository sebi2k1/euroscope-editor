/** Changes one value inside a line and leaves the rest of the line, spacing and comment included, alone. */

/** Splits off a trailing `; comment`. The spaces before it stay with the data. */
export function splitComment(line: string): { data: string; comment: string } {
  const at = line.indexOf(';');
  return at < 0 ? { data: line, comment: '' } : { data: line.slice(0, at), comment: line.slice(at) };
}

export const isBlank = (line: string): boolean => splitComment(line).data.trim() === '';

/** The colon-separated values of a line, trimmed, without its comment. */
export const colonFields = (line: string): string[] => splitComment(line).data.split(':').map((f) => f.trim());

/**
 * Sets colon-separated value number `index`. Pass null to drop that value and everything after it. Values that are
 * missing in between are written as empty.
 */
export function setColonField(line: string, index: number, value: string | null): string {
  const { data, comment } = splitComment(line);
  const fields = data.trimEnd().split(':');
  if (value === null) fields.length = Math.min(fields.length, index);
  else {
    while (fields.length <= index) fields.push('');
    const [, before = '', after = ''] = /^(\s*)\S.*?(\s*)$/.exec(fields[index]) ?? [];
    fields[index] = before + value + after;
  }
  return fields.join(':') + data.slice(data.trimEnd().length) + comment;
}

/** Start and end of a word in a line. */
export type Span = [start: number, end: number];

/** Puts a value in the place of a word. */
export const replaceSpan = (line: string, [start, end]: Span, value: string): string => line.slice(0, start) + value + line.slice(end);

export const spanOf = (match: RegExpExecArray): Span => [match.index, match.index + match[0].length];
