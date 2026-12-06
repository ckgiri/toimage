import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const shared = [
  'window',
  'document',
  'navigator',
  'location',
  'setTimeout',
  'clearTimeout',
  'requestAnimationFrame',
  'console',
  'process',
  'URL',
  'fetch',
  'Response',
  'Blob',
  'Buffer',
  'btoa',
  'Image',
  'ImageData',
  'OffscreenCanvas',
  'createImageBitmap',
  'DOMParser',
  'XMLSerializer',
  'getComputedStyle',
];

export default tseslint.config(
  { ignores: ['dist/', 'coverage/', 'node_modules/', 'docs/*.global.js'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: Object.fromEntries(shared.map((name) => [name, 'readonly'])) },
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  {
    // Code passed to page.evaluate() runs in the test page, where these are defined.
    files: ['test/browser/**', 'docs/**'],
    languageOptions: {
      globals: { toimage: 'readonly', toimageHtml: 'readonly', read: 'readonly', CDN: 'readonly', NOCORS: 'readonly' },
    },
  },
);
