// Copies the freshly built classic script into docs/, which GitHub Pages serves (main branch, /docs folder).
// A unit test fails when the copy in docs/ is out of date, so run `npm run docs` after changing src/.
import { copyFileSync } from 'node:fs';

copyFileSync('dist/toimage.global.js', 'docs/toimage.global.js');
console.log('Updated docs/toimage.global.js');
