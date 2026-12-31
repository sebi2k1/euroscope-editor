import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { OVERPASS } from '../src/core/osm/request.ts';

/**
 * Builds the app into one HTML file that works from disk. Its content policy names the only script and
 * style that may run and the only address that may be asked for something: the server with OpenStreetMap's data.
 * The browser itself forbids every other connection.
 */
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'dist/euroscope-ground-editor.html');

/** The licences of the app and of what else the page has in it. They have to go wherever it goes. */
function licences(): string {
  const read = (path: string) => readFileSync(join(ROOT, path), 'utf8').replaceAll('\r', '').trim();
  // The table has its own at the top.
  const [, table] = /^ \*\n([^]*?)\n \*\/$/m.exec(read('src/core/scenario/performance-data.ts'))!;
  return [
    ['EuroScope editor, https://github.com/sebi2k1/euroscope-editor', read('LICENSE')],
    ['Preact, https://preactjs.com', read('node_modules/preact/LICENSE')],
    ['Speeds of aircraft, https://github.com/vatsimnetwork/euroscope-performance-data', table.replace(/^ \* ?/gm, '')],
  ]
    .map((part) => part.join('\n\n'))
    .join('\n\n\n');
}

export async function buildPage(): Promise<string> {
  const result = await build({
    absWorkingDir: ROOT,
    entryPoints: ['src/ui/main.tsx', 'src/ui/style.css'],
    bundle: true,
    minify: true,
    write: false,
    outdir: 'out',
    format: 'iife',
    target: ['chrome123', 'firefox128', 'safari17.5'],
    jsx: 'automatic',
    jsxImportSource: 'preact',
    loader: { '.ese': 'binary', '.sct': 'binary', '.asr': 'binary', '.osm': 'binary', '.txt': 'binary' },
    legalComments: 'none',
    charset: 'utf8',
  });
  const text = (end: string) => result.outputFiles.find((f) => f.path.endsWith(end))!.text.trim();
  const js = text('.js').replaceAll('</script', '<\\/script');
  const css = text('.css');
  const hash = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;
  const policy = [
    "default-src 'none'",
    `script-src ${hash(js)}`,
    // Inline sizes and colours of single elements need the second entry.
    `style-src-elem ${hash(css)}`,
    "style-src-attr 'unsafe-inline'",
    `connect-src ${OVERPASS}`,
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>EuroScope editor</title>
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script>${js}</script>
</body>
</html>
<!--
${licences()}
-->
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const page = await buildPage();
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, page);
  console.log(`${OUT}, ${Math.round(Buffer.byteLength(page) / 1024)} kB`);
  if (process.argv.includes('--serve')) {
    createServer((_, res) => {
      buildPage().then(
        (html) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(html),
        (e) => res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }).end(String(e)),
      );
    }).listen(5173, '127.0.0.1', () => console.log('http://127.0.0.1:5173 (reload the page to rebuild)'));
  }
}
