/**
 * toimage: turn anything on a web page into an image.
 *
 * ```js
 * import { toImage, toPng, download } from 'toimage';
 *
 * const blob = await toImage(svgElement);                    // PNG Blob
 * const url = await toPng(canvas, { width: 400 });           // data URL, 400px wide
 * await download(chartSvg, 'chart.jpg', { scale: 2 });       // saves a JPEG at twice the size
 * ```
 *
 * Inputs: <svg> elements and SVG markup, canvases (also OffscreenCanvas), <img>, <video> (the current frame),
 * ImageBitmap, ImageData, Blob/File, and URLs. HTML elements are rendered by html2shot (`toimage/html`).
 */
import {
  DEFAULT_LIMITS,
  layout,
  SAFARI_LIMITS,
  typeFromName,
  type ImageType,
  type Layout,
  type SizeOptions,
} from './layout.js';
import { fromPage } from './page.js';
import { blobToDataUrl, clearCache, fetchBlob } from './resources.js';
import { inlineResources, parseSvg, setSize, svgSize, SVG_NS, svgToUrl } from './svg.js';

export type { Fit, ImageType, SizeOptions } from './layout.js';

export interface Options extends SizeOptions {
  /** Image type. Default `'image/png'`. */
  type?: ImageType;
  /** JPEG and WebP quality, from 0 to 1. Default: the browser's (about 0.92). */
  quality?: number;
  /** Fills the background. JPEG has no transparency, so it gets white unless this is set; `null` keeps it clear. */
  backgroundColor?: string | null;
}

/** Everything toimage can convert. */
export type Input =
  | Element
  | string
  | Blob
  | ImageData
  | ImageBitmap
  | OffscreenCanvas
  | HTMLCanvasElement
  | HTMLImageElement
  | HTMLVideoElement;

/** Renders an HTML element to a canvas. Set by `toimage/html`, or found as `window.html2shot`. */
export type HtmlRenderer = (
  element: Element,
  options: { scale: number; backgroundColor: null; width: number; height: number },
) => Promise<HTMLCanvasElement>;

let htmlRenderer: HtmlRenderer | undefined;

/** Lets toimage convert HTML elements. `toimage/html` calls this with html2shot. */
export function setHtmlRenderer(renderer: HtmlRenderer | undefined): void {
  htmlRenderer = renderer;
}

/** Something that can be drawn: its natural size in CSS pixels, and how to draw it into a box. */
interface Source {
  width: number;
  height: number;
  draw(ctx: CanvasRenderingContext2D, box: Layout, stretch: boolean): Promise<void> | void;
}

const isSafari = () =>
  typeof navigator !== 'undefined' && /^((?!chrome|chromium|android|crios|fxios).)*safari/i.test(navigator.userAgent);
const tag = (value: unknown) => Object.prototype.toString.call(value).slice(8, -1);
const nextFrame = () =>
  new Promise((resolve) =>
    typeof requestAnimationFrame === 'function' ? requestAnimationFrame(resolve) : setTimeout(resolve, 16),
  );

function browserOnly(): Document {
  if (typeof document === 'undefined') throw new Error('toimage runs in the browser (there is no document here)');
  return document;
}

/** Loads an image from a URL (data:, blob: or same-origin) and waits until it can be drawn. */
async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'sync';
  img.src = src;
  try {
    await img.decode();
  } catch {
    // decode() fails for some valid SVGs in Safari; fall back to the load event.
    if (!img.complete || !img.naturalWidth) {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('toimage: the image could not be decoded'));
      });
    }
  }
  return img;
}

const draw = (source: CanvasImageSource) => (ctx: CanvasRenderingContext2D, b: Layout) =>
  ctx.drawImage(source, b.dx, b.dy, b.dw, b.dh);

/** SVG drawn at its final size, so it stays sharp at any scale. */
function svgSource(svg: Element, natural: { width: number; height: number }, base: string): Source {
  return {
    ...natural,
    async draw(ctx, b, stretch) {
      setSize(svg, natural, Math.max(1, Math.round(b.dw)), Math.max(1, Math.round(b.dh)), stretch);
      await inlineResources(svg, base);
      const img = await loadImage(svgToUrl(svg));
      if (isSafari()) {
        // Safari paints an SVG with embedded images blank the first time; draw it once off-screen, then for real.
        const warm = document.createElement('canvas');
        warm.width = warm.height = 1;
        warm.getContext('2d')?.drawImage(img, 0, 0, 1, 1);
        await nextFrame();
      }
      ctx.drawImage(img, b.dx, b.dy, b.dw, b.dh);
    },
  };
}

async function blobSource(blob: Blob, base: string): Promise<Source> {
  const head = blob.type ? '' : await blob.slice(0, 256).text();
  if (blob.type === 'image/svg+xml' || /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) {
    const svg = parseSvg(await blob.text());
    return svgSource(svg, svgSize(svg), base);
  }
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      return { width: bitmap.width, height: bitmap.height, draw: draw(bitmap) };
    } catch {
      // Fall back to an <img>, which decodes a few more formats in some browsers.
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    return { width: img.naturalWidth, height: img.naturalHeight, draw: draw(img) };
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

const crossOrigin = (url: string) => {
  try {
    const target = new URL(url, document.baseURI);
    return target.protocol.startsWith('http') && target.origin !== location.origin;
  } catch {
    return false;
  }
};

async function imageSource(img: HTMLImageElement): Promise<Source> {
  const src = img.currentSrc || img.src;
  // A cross-origin image loaded without CORS would make the canvas unreadable. Fetch it with CORS instead.
  if (src && !img.crossOrigin && crossOrigin(src)) {
    try {
      return await blobSource(await fetchBlob(src), src);
    } catch {
      throw new Error(
        'toimage: this image comes from another site without CORS headers, so the browser does not allow reading it. ' +
          'Serve it with Access-Control-Allow-Origin and add crossorigin="anonymous" to the <img>.',
      );
    }
  }
  if (/\.svg(?:[?#]|$)|^data:image\/svg/i.test(src)) return blobSource(await fetchBlob(src), src);
  if (!img.complete || !img.naturalWidth) await img.decode().catch(() => undefined);
  if (!img.naturalWidth) throw new Error('toimage: the image has not loaded (or failed to load)');
  return { width: img.naturalWidth, height: img.naturalHeight, draw: draw(img) };
}

async function videoSource(video: HTMLVideoElement): Promise<Source> {
  if (video.readyState < 2) {
    await new Promise<void>((resolve, reject) => {
      video.addEventListener('loadeddata', () => resolve(), { once: true });
      video.addEventListener('error', () => reject(new Error('toimage: the video could not be loaded')), {
        once: true,
      });
    });
  }
  return { width: video.videoWidth, height: video.videoHeight, draw: draw(video) };
}

function htmlSource(el: Element): Source {
  const rect = el.getBoundingClientRect();
  const width = (el as HTMLElement).offsetWidth || rect.width;
  const height = (el as HTMLElement).offsetHeight || rect.height;
  return {
    width,
    height,
    async draw(ctx, b) {
      const render =
        htmlRenderer ??
        (globalThis as { html2shot?: { toCanvas?: HtmlRenderer } }).html2shot?.toCanvas?.bind(
          (globalThis as { html2shot?: object }).html2shot,
        );
      if (!render) {
        throw new Error(
          'toimage: converting HTML elements needs html2shot. Run `npm install html2shot` and import from ' +
            "'toimage/html' (or add html2shot's <script> tag before toimage).",
        );
      }
      const scale = Math.max(b.dw / width, b.dh / height);
      const canvas = await render(el, { scale, backgroundColor: null, width, height });
      ctx.drawImage(canvas, b.dx, b.dy, b.dw, b.dh);
    },
  };
}

/** Works out what the input is. */
async function resolve(input: Input): Promise<Source> {
  if (typeof input === 'string') {
    const text = input.trim();
    if (text.startsWith('<')) {
      const svg = parseSvg(text);
      return svgSource(svg, svgSize(svg), document.baseURI);
    }
    const url = new URL(text, document.baseURI).href;
    return blobSource(await fetchBlob(url), url);
  }
  const kind = tag(input);
  if (kind === 'ImageData') {
    const data = input as ImageData;
    const canvas = document.createElement('canvas');
    canvas.width = data.width;
    canvas.height = data.height;
    canvas.getContext('2d')!.putImageData(data, 0, 0);
    return { width: data.width, height: data.height, draw: draw(canvas) };
  }
  if (kind === 'ImageBitmap' || kind === 'OffscreenCanvas') {
    const source = input as ImageBitmap | OffscreenCanvas;
    return { width: source.width, height: source.height, draw: draw(source) };
  }
  if (typeof Blob !== 'undefined' && input instanceof Blob) return blobSource(input, document.baseURI);
  const el = input as Element;
  if (el && el.nodeType === 1) {
    if (el.namespaceURI === SVG_NS) {
      if (el.localName !== 'svg') throw new TypeError('toimage: pass the <svg> element, not a part of it');
      const svg = el as SVGSVGElement;
      const rect = svg.getBoundingClientRect();
      const natural = rect.width > 0 && rect.height > 0 ? { width: rect.width, height: rect.height } : svgSize(svg);
      return svgSource(await fromPage(svg), natural, svg.ownerDocument.baseURI);
    }
    switch (el.localName) {
      case 'canvas': {
        const canvas = el as HTMLCanvasElement;
        return { width: canvas.width, height: canvas.height, draw: draw(canvas) };
      }
      case 'img':
        return imageSource(el as HTMLImageElement);
      case 'video':
        return videoSource(el as HTMLVideoElement);
      default:
        return htmlSource(el);
    }
  }
  throw new TypeError(`toimage: can't convert ${kind === 'Object' ? 'this value' : `a ${kind}`} to an image`);
}

let active = 0;

/** Draws the input on a new canvas, sized by the options. */
export async function toCanvas(input: Input, options: Options = {}): Promise<HTMLCanvasElement> {
  const doc = browserOnly();
  active++;
  try {
    const source = await resolve(input);
    const box = layout(source.width, source.height, options, isSafari() ? SAFARI_LIMITS : DEFAULT_LIMITS);
    const canvas = doc.createElement('canvas');
    canvas.width = box.canvasWidth;
    canvas.height = box.canvasHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('toimage: the browser could not create a canvas this big');
    const background =
      options.backgroundColor === undefined
        ? options.type === 'image/jpeg'
          ? '#ffffff'
          : null
        : options.backgroundColor;
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    await source.draw(ctx, box, options.fit === 'fill' && options.width !== undefined && options.height !== undefined);
    return canvas;
  } finally {
    if (--active === 0) clearCache();
  }
}

function encode(canvas: HTMLCanvasElement, type: ImageType, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('toimage: the browser could not encode the image'))),
      type,
      quality,
    ),
  );
}

/** Converts the input to an image Blob. PNG by default. */
export async function toBlob(input: Input, options: Options = {}): Promise<Blob> {
  const type = options.type ?? 'image/png';
  return encode(await toCanvas(input, { ...options, type }), type, options.quality);
}

/** Converts the input to an image Blob (PNG by default). The same as `toBlob`. */
export const toImage = toBlob;

/** Converts the input to a data URL. PNG by default. */
export async function toDataUrl(input: Input, options: Options = {}): Promise<string> {
  return blobToDataUrl(await toBlob(input, options));
}

/** A PNG data URL. */
export const toPng = (input: Input, options: Omit<Options, 'type'> = {}) =>
  toDataUrl(input, { ...options, type: 'image/png' });
/** A JPEG data URL (white background unless `backgroundColor` says otherwise). */
export const toJpeg = (input: Input, options: Omit<Options, 'type'> = {}) =>
  toDataUrl(input, { ...options, type: 'image/jpeg' });
/** A WebP data URL. A browser without a WebP encoder (some Safari versions) returns PNG instead. */
export const toWebp = (input: Input, options: Omit<Options, 'type'> = {}) =>
  toDataUrl(input, { ...options, type: 'image/webp' });

/** An ImageBitmap, ready to draw anywhere (including workers). */
export async function toImageBitmap(input: Input, options: Options = {}): Promise<ImageBitmap> {
  return createImageBitmap(await toCanvas(input, options));
}

/** Converts the input and saves it as a file. The type comes from the file name unless `type` is set. */
export async function download(input: Input, filename = 'image.png', options: Options = {}): Promise<void> {
  const blob = await toBlob(input, { ...options, type: options.type ?? typeFromName(filename) });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export default toImage;
