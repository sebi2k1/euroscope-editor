/** How a file on the disk looked when we last saw it. */
export interface Stamp {
  modified: number;
  size: number;
}

export const stampOn = (file: File): Stamp => ({ modified: file.lastModified, size: file.size });

export const isSameStamp = (a: Stamp, b: Stamp): boolean => a.modified === b.modified && a.size === b.size;

export const stampOf = async (handle: FileSystemFileHandle): Promise<Stamp> => stampOn(await handle.getFile());

/** True for the error Chrome gives when a file lies in a folder that it protects from all pages. */
export const isProtected = (e: unknown): boolean => e instanceof DOMException && e.name === 'SecurityError';

type WithPermission = FileSystemFileHandle & {
  queryPermission?: (options: { mode: 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (options: { mode: 'readwrite' }) => Promise<PermissionState>;
};

/** Has the browser ask for permission to change a file, unless it was given before. */
export async function mayWrite(handle: WithPermission): Promise<boolean> {
  if (!handle.queryPermission || (await handle.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
  return (await handle.requestPermission!({ mode: 'readwrite' })) === 'granted';
}

/** Replaces the content of a file and reads it back, so that "saved" means it is on disk. */
export async function writeHandle(handle: FileSystemFileHandle, bytes: Uint8Array<ArrayBuffer>): Promise<Stamp> {
  const stream = await handle.createWritable();
  await stream.write(bytes);
  await stream.close();
  const file = await handle.getFile();
  if (!isSameContent(new Uint8Array(await file.arrayBuffer()), bytes)) throw new Error('What is on disk now isn’t what was written. Check the file.');
  return stampOn(file);
}

export const isSameContent = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, i) => byte === b[i]);

export function download(name: string, bytes: Uint8Array<ArrayBuffer>): void {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
