// Builds the classic <script> file (dist/toimage.global.js) from src/global.ts.
import { rmSync } from 'node:fs';
import { build } from 'esbuild';

await build({
  entryPoints: [new URL('../src/global.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')],
  outfile: new URL('../dist/toimage.global.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2018',
  legalComments: 'none',
});
// tsc also compiled global.ts as a module; only the bundled file is shipped.
for (const file of ['global.js', 'global.d.ts']) rmSync(new URL(`../dist/${file}`, import.meta.url), { force: true });
