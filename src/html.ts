/**
 * toimage with HTML support: the same API, and HTML elements are rendered by html2shot.
 *
 * ```js
 * import { toPng } from 'toimage/html';
 * const url = await toPng(document.querySelector('.card'));
 * ```
 *
 * html2shot is loaded the first time an HTML element is converted.
 */
import { setHtmlRenderer } from './index.js';

export * from './index.js';
export { default } from './index.js';

setHtmlRenderer(async (element, options) => {
  const { toCanvas } = await import('html2shot');
  return toCanvas(element, options);
});
