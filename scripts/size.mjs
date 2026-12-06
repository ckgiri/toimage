// Fails when the minified and gzipped bundles grow past the limits promised in the README.
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const path = (file) => new URL(`../dist/${file}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const LIMITS = { 'index.js': 5800, 'toimage.global.js': 6000 };
let failed = false;
for (const [file, limit] of Object.entries(LIMITS)) {
  // The ESM entry is bundled as an app would bundle it; html2shot is a separate, optional package.
  const { outputFiles } = await build({
    entryPoints: [path(file)],
    bundle: true,
    minify: true,
    write: false,
    format: file.endsWith('global.js') ? 'iife' : 'esm',
    external: ['html2shot'],
  });
  const size = gzipSync(outputFiles[0].contents).length;
  console.log(`${file}: ${size} bytes minified and gzipped (limit ${limit})`);
  if (size > limit) failed = true;
}
if (failed) process.exit(1);
