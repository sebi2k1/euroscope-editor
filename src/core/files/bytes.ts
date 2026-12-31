/** Text as the bytes of a EuroScope file. */

export type Encoding = 'utf-8' | 'windows-1252';

/** A character that the file's encoding has no byte for. */
export class EncodingError extends Error {
  constructor(char: string) {
    super(`The character “${char}” can't be written in this file's encoding (Windows-1252).`);
  }
}

const SPECIAL = /[^\x00-\x7f]/;
const windows1252 = new TextDecoder('windows-1252');
const strictUtf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const utf8Encoder = new TextEncoder();

const EVERY_BYTE = Uint8Array.from({ length: 256 }, (_, byte) => byte);
const byteOf = new Map([...windows1252.decode(EVERY_BYTE)].map((char, byte) => [char, byte]));

export const hasSpecialCharacters = (text: string): boolean => SPECIAL.test(text);

/** One character for each byte, so that positions in the text are positions in the file. */
export const characterPerByte = (bytes: Uint8Array): string => windows1252.decode(bytes);

export const isUtf16 = (bytes: Uint8Array): boolean => (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff);

/** Each line is decoded on its own, because real files mix encodings. */
export function decode(bytes: Uint8Array): { text: string; encoding: Encoding } {
  try {
    return { text: strictUtf8.decode(bytes), encoding: 'utf-8' };
  } catch {
    return { text: windows1252.decode(bytes), encoding: 'windows-1252' };
  }
}

export function encode(text: string, encoding: Encoding): Uint8Array {
  if (encoding === 'utf-8' || !hasSpecialCharacters(text)) return utf8Encoder.encode(text);
  return Uint8Array.from([...text], (char) => {
    const byte = byteOf.get(char);
    if (byte === undefined) throw new EncodingError(char);
    return byte;
  });
}

export function concat(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}
