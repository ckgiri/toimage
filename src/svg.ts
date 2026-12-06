/** Preparing SVG for drawing on a canvas: size, self-contained resources, and references. */
import { urlToDataUrl } from './resources.js';

export const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

/** An absolute length in user units (`120`, `120px`), or undefined for relative ones (`100%`, `2em`). */
export function length(value: string | null): number | undefined {
  const match = value ? /^\s*(\d*\.?\d+(?:e[+-]?\d+)?)\s*(?:px)?\s*$/i.exec(value) : null;
  const n = match ? parseFloat(match[1]!) : NaN;
  return n > 0 ? n : undefined;
}

/** The `viewBox` as [x, y, width, height], or undefined when missing or invalid. */
export function viewBox(svg: Element): [number, number, number, number] | undefined {
  const parts = (svg.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  return parts.length === 4 && parts.every(Number.isFinite) && parts[2]! > 0 && parts[3]! > 0
    ? (parts as [number, number, number, number])
    : undefined;
}

/** The size an SVG asks for: width and height, or the viewBox, or the browser default of 300 × 150. */
export function svgSize(svg: Element): { width: number; height: number } {
  const width = length(svg.getAttribute('width'));
  const height = length(svg.getAttribute('height'));
  const box = viewBox(svg);
  if (width && height) return { width, height };
  if (box) {
    const ratio = box[3] / box[2];
    if (width) return { width, height: width * ratio };
    if (height) return { width: height / ratio, height };
    return { width: box[2], height: box[3] };
  }
  return { width: width ?? 300, height: height ?? 150 };
}

/** Parses SVG markup. Throws a readable error for invalid markup. */
export function parseSvg(markup: string): Element {
  const doc = new DOMParser().parseFromString(markup.trim(), 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) {
    throw new Error('toimage: the SVG markup is not valid XML');
  }
  return root;
}

/**
 * Sets the size the SVG is drawn at. A viewBox is added when missing so the drawing scales instead of being cut
 * off, and `stretch` lets it fill a box with a different aspect ratio.
 */
export function setSize(
  svg: Element,
  natural: { width: number; height: number },
  width: number,
  height: number,
  stretch = false,
): void {
  if (!viewBox(svg)) svg.setAttribute('viewBox', `0 0 ${natural.width} ${natural.height}`);
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  if (stretch) svg.setAttribute('preserveAspectRatio', 'none');
  // An inline width or height (style="width:100%") would win over the attributes.
  const style = svg.getAttribute('style');
  if (style) {
    const kept = style
      .split(';')
      .filter((rule) => !/^\s*(?:min-|max-)?(?:width|height)\s*:/i.test(rule))
      .join(';');
    svg.setAttribute('style', kept);
  }
}

/** A 1 × 1 transparent GIF. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const URL_IN_CSS = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;

/** Replaces external url(...) references in CSS text with data URLs. Fragment references (#id) stay. */
export async function inlineCss(css: string, base: string): Promise<string> {
  const found = new Map<string, Promise<string | undefined>>();
  for (const match of css.matchAll(URL_IN_CSS)) {
    const url = match[2]!.trim();
    if (url.startsWith('#') || url.startsWith('data:') || found.has(url)) continue;
    found.set(
      url,
      urlToDataUrl(new URL(url, base).href).catch(() => undefined),
    );
  }
  if (!found.size) return css;
  const resolved = new Map<string, string | undefined>();
  for (const [url, pending] of found) resolved.set(url, await pending);
  return css.replace(URL_IN_CSS, (whole, _quote: string, url: string) => {
    const data = resolved.get(url.trim());
    return data ? `url("${data}")` : whole;
  });
}

const hrefOf = (el: Element) =>
  el.getAttribute('href') ?? el.getAttributeNS(XLINK_NS, 'href') ?? el.getAttribute('xlink:href');

function setHref(el: Element, value: string): void {
  el.removeAttributeNS(XLINK_NS, 'href');
  el.removeAttribute('xlink:href');
  el.setAttribute('href', value);
}

/**
 * Makes an SVG self-contained: an SVG drawn as an image can't load anything, so images, CSS url(...) files and
 * symbols from external sprite files are inlined. Files that can't be loaded are left out.
 */
export async function inlineResources(svg: Element, base: string): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const el of Array.from(svg.querySelectorAll('image, feImage'))) {
    const href = hrefOf(el);
    if (!href || href.startsWith('data:') || href.startsWith('#')) continue;
    jobs.push(
      urlToDataUrl(new URL(href, base).href).then(
        (data) => setHref(el, data),
        // Chrome draws a broken-image icon for an image it can't load; a clear pixel draws nothing.
        () => setHref(el, BLANK),
      ),
    );
  }
  for (const el of Array.from(svg.querySelectorAll('use'))) {
    const href = hrefOf(el);
    if (!href || href.startsWith('#') || !href.includes('#')) continue;
    jobs.push(inlineSymbol(svg, el, new URL(href, base)));
  }
  for (const el of [svg, ...Array.from(svg.querySelectorAll('[style]'))]) {
    const style = el.getAttribute('style');
    if (style?.includes('url(')) jobs.push(inlineCss(style, base).then((css) => el.setAttribute('style', css)));
  }
  for (const el of Array.from(svg.querySelectorAll('style'))) {
    const css = el.textContent ?? '';
    if (css.includes('url('))
      jobs.push(
        inlineCss(css, base).then((text) => {
          el.textContent = text;
        }),
      );
  }
  await Promise.all(jobs);
}

/** `<use href="sprite.svg#icon">`: copies the symbol into the SVG and points to it. */
async function inlineSymbol(svg: Element, use: Element, url: URL): Promise<void> {
  const id = decodeURIComponent(url.hash.slice(1));
  url.hash = '';
  try {
    const sprite = parseSvg(await (await fetch(url.href, { mode: 'cors' })).text());
    const symbol = sprite.querySelector(`[id="${CSS_escape(id)}"]`);
    if (!symbol) return;
    const localId = `toimage-${id}`;
    if (!svg.querySelector(`[id="${CSS_escape(localId)}"]`)) {
      const copy = svg.ownerDocument.importNode(symbol, true) as Element;
      copy.setAttribute('id', localId);
      defs(svg).appendChild(copy);
    }
    setHref(use, `#${localId}`);
  } catch {
    // Leave it: a missing icon is better than a failed conversion.
  }
}

/** The SVG's first <defs>, created when missing. */
export function defs(svg: Element): Element {
  let el = Array.from(svg.children).find((child) => child.localName === 'defs');
  if (!el) {
    el = svg.ownerDocument.createElementNS(SVG_NS, 'defs');
    svg.insertBefore(el, svg.firstChild);
  }
  return el;
}

const REF = /url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/g;

/** Ids the SVG points to (`href="#id"`, `fill="url(#id)"`) that are not inside it. */
export function missingRefs(svg: Element): string[] {
  const wanted = new Set<string>();
  for (const el of [svg, ...Array.from(svg.querySelectorAll('*'))]) {
    for (const attr of Array.from(el.attributes)) {
      if (attr.localName === 'href' && attr.value.startsWith('#')) wanted.add(decodeURIComponent(attr.value.slice(1)));
      else for (const match of attr.value.matchAll(REF)) wanted.add(match[1]!);
    }
  }
  return [...wanted].filter((id) => id && !svg.querySelector(`[id="${CSS_escape(id)}"]`));
}

/** Escapes a value for an attribute selector in double quotes. */
function CSS_escape(value: string): string {
  return value.replace(/["\\]/g, '\\$&');
}

/** SVG as a data URL for an <img>. */
export function svgToUrl(svg: Element): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
}
