/** Sector files are built into the page as bytes, see scripts/build.ts. */
declare module '*.ese' {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}
declare module '*.sct' {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}
declare module '*.asr' {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}
declare module '*.osm' {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}
declare module '*.txt' {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}
