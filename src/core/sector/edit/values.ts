import { EditError } from '../../files/history.ts';

/** What people may type. Each function returns the value as it goes into the file, or throws a message for the person. */

export function plainText(value: string, what: string): string {
  const text = value.trim();
  if (/[:;\r\n]/.test(text)) throw new EditError(`${what} can’t contain “:” or “;”.`);
  return text;
}

export function filledText(value: string, what: string): string {
  const text = value.trim();
  if (text === '' || /[:;\r\n]/.test(text)) throw new EditError(`${what} can’t be empty or contain “:” or “;”.`);
  return text;
}

export function speedValue(value: string): string {
  const speed = value.trim();
  if (!/^\d+$/.test(speed)) throw new EditError('The speed is a whole number of knots.');
  return speed;
}

export function colorValue(value: string): string {
  if (!/^\S+$/.test(value)) throw new EditError('A colour is one word or one number.');
  return value;
}
