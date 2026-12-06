/**
 * An <svg> that is on the page can be styled by the page's CSS and point to things outside itself. Drawn as an
 * image it sees neither, so the styles it uses, the web fonts its text needs and the outside things it points to
 * (gradients, symbols in a sprite on the page) are copied into it.
 */
import { blobToDataUrl, fetchBlob } from './resources.js';
import { defs, missingRefs } from './svg.js';

/** Styles that the page's CSS commonly sets on SVG. */
const PROPS = [
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'opacity',
  'display',
  'visibility',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'letter-spacing',
  'text-anchor',
  'dominant-baseline',
  'stop-color',
  'stop-opacity',
  'mix-blend-mode',
  'paint-order',
];

/** Copies the computed styles of `from` and its descendants onto the matching elements of `to`. */
function copyStyles(from: Element, to: Element, win: Window): void {
  const sources = [from, ...Array.from(from.querySelectorAll('*'))];
  const targets = [to, ...Array.from(to.querySelectorAll('*'))];
  sources.forEach((source, i) => {
    const target = targets[i];
    if (!target) return;
    const computed = win.getComputedStyle(source);
    let css = target.getAttribute('style') ?? '';
    if (css && !css.trim().endsWith(';')) css += ';';
    for (const name of PROPS) {
      const value = computed.getPropertyValue(name);
      // Only display:none is copied: a <symbol> computes as display:inline but must stay hidden.
      if (value && (name !== 'display' || value === 'none')) css += `${name}:${value};`;
    }
    if (i === 0) css += `color:${computed.color};`; // for currentColor
    target.setAttribute('style', css);
  });
}

/** Web fonts (@font-face) for the font families the SVG's text uses, with the font files inlined. */
async function fontFaces(svg: Element, win: Window): Promise<string> {
  const families = new Set<string>();
  for (const el of Array.from(svg.querySelectorAll('text, tspan, textPath'))) {
    for (const family of win.getComputedStyle(el).fontFamily.split(',')) {
      families.add(
        family
          .trim()
          .replace(/^['"]|['"]$/g, '')
          .toLowerCase(),
      );
    }
  }
  if (!families.size) return '';
  const rules: CSSFontFaceRule[] = [];
  const visit = (list: CSSRuleList) => {
    for (const rule of Array.from(list)) {
      if (rule.constructor.name === 'CSSFontFaceRule' || (rule as CSSRule).type === 5)
        rules.push(rule as CSSFontFaceRule);
      else if ('cssRules' in rule && (rule as CSSGroupingRule).cssRules) visit((rule as CSSGroupingRule).cssRules);
      else if ('styleSheet' in rule && (rule as CSSImportRule).styleSheet)
        safe(() => visit((rule as CSSImportRule).styleSheet!.cssRules));
    }
  };
  for (const sheet of Array.from(win.document.styleSheets)) safe(() => visit(sheet.cssRules));
  const faces = await Promise.all(
    rules.map(async (rule) => {
      const family = rule.style
        .getPropertyValue('font-family')
        .trim()
        .replace(/^['"]|['"]$/g, '');
      if (!families.has(family.toLowerCase())) return '';
      const src = rule.style.getPropertyValue('src');
      const urls = [...src.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)\s*(?:format\(\s*['"]?([^'")]+)['"]?\s*\))?/g)];
      const pick = urls.find((m) => m[2] === 'woff2') ?? urls[0];
      if (!pick) return '';
      try {
        const base = rule.parentStyleSheet?.href ?? win.document.baseURI;
        const data = await blobToDataUrl(await fetchBlob(new URL(pick[1]!, base).href));
        return rule.cssText.replace(src, `url("${data}")${pick[2] ? ` format("${pick[2]}")` : ''}`);
      } catch {
        return '';
      }
    }),
  );
  return faces.join('');
}

function safe(fn: () => void): void {
  try {
    fn();
  } catch {
    // Cross-origin stylesheets can't be read; their fonts are skipped.
  }
}

/** A self-contained copy of an <svg> from the page. */
export async function fromPage(svg: SVGSVGElement): Promise<Element> {
  const doc = svg.ownerDocument;
  const win = doc.defaultView ?? window;
  const clone = svg.cloneNode(true) as Element;
  copyStyles(svg, clone, win);

  // Gradients, patterns, filters and symbols it points to that live elsewhere on the page.
  const root = svg.getRootNode() as Document | ShadowRoot;
  for (let round = 0; round < 10; round++) {
    const missing = missingRefs(clone);
    let added = 0;
    for (const id of missing) {
      const source = root.getElementById?.(id) ?? doc.getElementById(id);
      if (!source) continue;
      const copy = source.cloneNode(true) as Element;
      copyStyles(source, copy, win);
      // A <symbol> or gradient copied as is; an <svg> sprite contributes its children.
      defs(clone).appendChild(copy);
      added++;
    }
    if (!added) break;
  }

  const fonts = await fontFaces(svg, win);
  if (fonts) {
    const style = doc.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = fonts;
    clone.insertBefore(style, clone.firstChild);
  }
  return clone;
}
