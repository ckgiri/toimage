// Stands in for html2shot in the browser tests: paints the element's background color, and records the call.
export async function toCanvas(element, options) {
  (window.html2shotCalls ??= []).push(options);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(options.width * options.scale);
  canvas.height = Math.round(options.height * options.scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = getComputedStyle(element).backgroundColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}
