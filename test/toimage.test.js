import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { DEFAULT_LIMITS, layout, SAFARI_LIMITS, typeFromName } from '../dist/layout.js';
import { blobToDataUrl, clearCache, fetchBlob, urlToDataUrl } from '../dist/resources.js';
import {
  defs,
  inlineCss,
  inlineResources,
  length,
  missingRefs,
  parseSvg,
  setSize,
  svgSize,
  svgToUrl,
  viewBox,
} from '../dist/svg.js';

const { window } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://example.com/page/' });
globalThis.DOMParser = window.DOMParser;
globalThis.XMLSerializer = window.XMLSerializer;

const realFetch = globalThis.fetch;
let requests;
/** A fake network: url -> { body, type, status } or an Error to throw. */
function network(routes) {
  requests = [];
  globalThis.fetch = async (url) => {
    requests.push(url);
    if (url.startsWith('data:')) return realFetch(url);
    const route = routes[url];
    if (route instanceof Error || !route) throw route ?? new TypeError('Failed to fetch');
    return new Response(route.body, {
      status: route.status ?? 200,
      headers: { 'content-type': route.type ?? 'image/png' },
    });
  };
}
beforeEach(() => clearCache());
afterEach(() => {
  globalThis.fetch = realFetch;
});

const svg = (markup) => parseSvg(markup);

describe('layout', () => {
  it('uses the natural size by default', () => {
    assert.deepEqual(layout(200, 100), {
      canvasWidth: 200,
      canvasHeight: 100,
      dx: 0,
      dy: 0,
      dw: 200,
      dh: 100,
      scaledDown: false,
    });
  });

  it('follows the aspect ratio when only width or height is given', () => {
    const w = layout(200, 100, { width: 50 });
    assert.deepEqual([w.canvasWidth, w.canvasHeight], [50, 25]);
    const h = layout(200, 100, { height: 50 });
    assert.deepEqual([h.canvasWidth, h.canvasHeight], [100, 50]);
  });

  it('fits a box: contain (default), cover, fill and inside', () => {
    const contain = layout(200, 100, { width: 100, height: 100 });
    assert.deepEqual(contain, {
      canvasWidth: 100,
      canvasHeight: 100,
      dx: 0,
      dy: 25,
      dw: 100,
      dh: 50,
      scaledDown: false,
    });
    const cover = layout(200, 100, { width: 100, height: 100, fit: 'cover' });
    assert.deepEqual(cover, {
      canvasWidth: 100,
      canvasHeight: 100,
      dx: -50,
      dy: 0,
      dw: 200,
      dh: 100,
      scaledDown: false,
    });
    const fill = layout(200, 100, { width: 100, height: 100, fit: 'fill' });
    assert.deepEqual([fill.dw, fill.dh, fill.dx, fill.dy], [100, 100, 0, 0]);
    const inside = layout(200, 100, { width: 100, height: 100, fit: 'inside' });
    assert.deepEqual([inside.canvasWidth, inside.canvasHeight, inside.dx], [100, 50, 0]);
  });

  it('multiplies by scale and pixelRatio', () => {
    const l = layout(100, 50, { scale: 2, pixelRatio: 1.5 });
    assert.deepEqual([l.canvasWidth, l.canvasHeight, l.dw], [300, 150, 300]);
  });

  it('shrinks to the canvas limits instead of failing', () => {
    const big = layout(10000, 5000, { scale: 4 });
    assert.equal(big.scaledDown, true);
    assert.ok(big.canvasWidth <= DEFAULT_LIMITS.side);
    const safari = layout(5000, 5000, {}, SAFARI_LIMITS);
    assert.ok(safari.canvasWidth * safari.canvasHeight <= SAFARI_LIMITS.area);
    assert.equal(Math.round(safari.dw), safari.canvasWidth);
  });

  it('rejects inputs without a size and bad options', () => {
    assert.throws(() => layout(0, 10), /has no size/);
    assert.throws(() => layout(10, 10, { width: -1 }), /width must be a positive number/);
    assert.throws(() => layout(10, 10, { scale: Infinity }), /scale must be a positive number/);
  });

  it('never makes a canvas smaller than 1 pixel', () => {
    const l = layout(1, 1, { scale: 0.1 });
    assert.deepEqual([l.canvasWidth, l.canvasHeight], [1, 1]);
  });
});

describe('typeFromName', () => {
  it('reads the extension', () => {
    assert.equal(typeFromName('photo.JPG'), 'image/jpeg');
    assert.equal(typeFromName('a.jpeg'), 'image/jpeg');
    assert.equal(typeFromName('a.webp'), 'image/webp');
    assert.equal(typeFromName('a.png'), 'image/png');
    assert.equal(typeFromName('chart'), 'image/png');
  });
});

describe('svg size', () => {
  it('length: absolute units only', () => {
    assert.equal(length('120'), 120);
    assert.equal(length(' 12.5px '), 12.5);
    assert.equal(length('1e2'), 100);
    assert.equal(length('100%'), undefined);
    assert.equal(length('2em'), undefined);
    assert.equal(length('0'), undefined);
    assert.equal(length(null), undefined);
  });

  it('viewBox: four numbers with a positive size', () => {
    assert.deepEqual(viewBox(svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0,0 24 12"/>')), [0, 0, 24, 12]);
    assert.equal(viewBox(svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 0 10"/>')), undefined);
    assert.equal(viewBox(svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="nope"/>')), undefined);
  });

  it('svgSize: attributes, then the viewBox ratio, then 300 × 150', () => {
    const size = (attrs) => svgSize(svg(`<svg xmlns="http://www.w3.org/2000/svg" ${attrs}/>`));
    assert.deepEqual(size('width="40" height="20"'), { width: 40, height: 20 });
    assert.deepEqual(size('width="40" viewBox="0 0 10 5"'), { width: 40, height: 20 });
    assert.deepEqual(size('height="20" viewBox="0 0 10 5"'), { width: 40, height: 20 });
    assert.deepEqual(size('viewBox="0 0 24 12"'), { width: 24, height: 12 });
    assert.deepEqual(size('width="100%" viewBox="0 0 24 12"'), { width: 24, height: 12 });
    assert.deepEqual(size(''), { width: 300, height: 150 });
    assert.deepEqual(size('width="50"'), { width: 50, height: 150 });
  });

  it('setSize: adds a viewBox, sets the size, removes inline sizes, and can stretch', () => {
    const el = svg(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="5" style="width:100%;color:red;max-height: 2px"/>',
    );
    setSize(el, { width: 10, height: 5 }, 200, 50, true);
    assert.equal(el.getAttribute('viewBox'), '0 0 10 5');
    assert.equal(el.getAttribute('width'), '200');
    assert.equal(el.getAttribute('height'), '50');
    assert.equal(el.getAttribute('preserveAspectRatio'), 'none');
    assert.equal(el.getAttribute('style'), 'color:red');
    const kept = svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>');
    setSize(kept, { width: 1, height: 1 }, 2, 2);
    assert.equal(kept.getAttribute('viewBox'), '0 0 1 1');
    assert.equal(kept.getAttribute('preserveAspectRatio'), null);
  });
});

describe('parseSvg and svgToUrl', () => {
  it('parses markup and rejects invalid or non-SVG markup', () => {
    assert.equal(parseSvg('  <svg xmlns="http://www.w3.org/2000/svg"/>').localName, 'svg');
    assert.throws(() => parseSvg('<svg xmlns="http://www.w3.org/2000/svg"><g></svg>'), /not valid XML/);
    assert.throws(() => parseSvg('<div xmlns="http://www.w3.org/1999/xhtml"/>'), /not valid XML/);
  });

  it('makes a data URL with the namespace', () => {
    const url = svgToUrl(svg('<svg xmlns="http://www.w3.org/2000/svg" width="1"/>'));
    assert.match(url, /^data:image\/svg\+xml;charset=utf-8,/);
    assert.match(decodeURIComponent(url), /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  });
});

describe('references', () => {
  it('missingRefs: hrefs and url(#id) that point outside the SVG', () => {
    const el = svg(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
        '<linearGradient id="here"/><use href="#icon"/><use xlink:href="#other%20one"/>' +
        '<rect fill="url(#here)" stroke="url(\'#away\')" style="filter:url(#blur)"/><a href="https://x.test/#no"/></svg>',
    );
    assert.deepEqual(missingRefs(el).sort(), ['away', 'blur', 'icon', 'other one']);
  });

  it('defs: reuses the first <defs> or creates one at the top', () => {
    const el = svg('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>');
    const created = defs(el);
    assert.equal(el.firstChild, created);
    assert.equal(defs(el), created);
  });
});

describe('inlining', () => {
  it('inlineCss: replaces external url(...) with data URLs, keeps fragments, data and failures', async () => {
    network({ 'https://example.com/page/bg.png': { body: 'PNG' }, 'https://cdn.test/a.png': { body: 'A' } });
    const css = await inlineCss(
      'a{background:url(bg.png)} b{mask:url("https://cdn.test/a.png")} c{fill:url(#g)} d{x:url(data:,1)} e{y:url(gone.png)} f{z:url(bg.png)}',
      'https://example.com/page/',
    );
    assert.match(css, /a\{background:url\("data:image\/png;base64,UE5H"\)\}/);
    assert.match(css, /b\{mask:url\("data:image\/png;base64,QQ=="\)\}/);
    assert.match(css, /c\{fill:url\(#g\)\}/);
    assert.match(css, /d\{x:url\(data:,1\)\}/);
    assert.match(css, /e\{y:url\(gone\.png\)\}/, 'a file that fails to load is left as it was');
    assert.equal(requests.filter((u) => u.endsWith('bg.png')).length, 1, 'each file is fetched once');
    assert.equal(await inlineCss('a{color:red}', 'https://example.com/'), 'a{color:red}');
  });

  it('inlineResources: images, CSS, and symbols from sprite files', async () => {
    network({
      'https://example.com/page/photo.png': { body: 'P' },
      'https://example.com/page/tile.png': { body: 'T' },
      'https://example.com/icons.svg': {
        type: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg"><symbol id="star"><path d="M0 0"/></symbol></svg>',
      },
    });
    const el = svg(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" style="background:url(tile.png)">' +
        '<style>rect{fill:url(tile.png)}</style><style>g{}</style>' +
        '<image xlink:href="photo.png"/><image href="data:image/png;base64,AA=="/><image href="#local"/><image/>' +
        '<feImage href="missing.png"/>' +
        '<use href="/icons.svg#star"/><use href="/icons.svg#star"/><use href="/icons.svg#nope"/><use href="/broken.svg#x"/>' +
        '<use href="#local"/><use href="plain.svg"/><g style="stroke:red"/></svg>',
    );
    await inlineResources(el, 'https://example.com/page/');
    const images = el.querySelectorAll('image');
    assert.equal(images[0].getAttribute('href'), 'data:image/png;base64,UA==');
    assert.equal(images[0].getAttributeNS('http://www.w3.org/1999/xlink', 'href'), null);
    assert.equal(images[1].getAttribute('href'), 'data:image/png;base64,AA==');
    assert.match(
      el.querySelector('feImage').getAttribute('href'),
      /^data:image\/gif;base64,/,
      'a clear pixel when it fails',
    );
    assert.match(el.getAttribute('style'), /data:image\/png;base64,VA==/);
    assert.match(el.querySelector('style').textContent, /data:image\/png;base64,VA==/);
    const uses = el.querySelectorAll('use');
    assert.equal(uses[0].getAttribute('href'), '#toimage-star');
    assert.equal(uses[1].getAttribute('href'), '#toimage-star');
    assert.equal(el.querySelectorAll('[id="toimage-star"]').length, 1, 'the symbol is copied once');
    assert.equal(uses[2].getAttribute('href'), '/icons.svg#nope', 'a symbol that is not in the sprite');
    assert.equal(uses[3].getAttribute('href'), '/broken.svg#x', 'a sprite that fails to load');
  });
});

describe('resources', () => {
  it('blobToDataUrl: base64 with the type, large files too', async () => {
    assert.equal(await blobToDataUrl(new Blob(['hi'], { type: 'text/plain' })), 'data:text/plain;base64,aGk=');
    assert.equal(await blobToDataUrl(new Blob([])), 'data:application/octet-stream;base64,');
    const big = new Uint8Array(100000).fill(65);
    const url = await blobToDataUrl(new Blob([big]));
    assert.equal(Buffer.from(url.split(',')[1], 'base64').length, 100000);
  });

  it('fetchBlob: readable errors for network failures and bad status', async () => {
    network({ 'https://a.test/404': { body: '', status: 404 } });
    await assert.rejects(fetchBlob('https://a.test/404'), /could not load https:\/\/a\.test\/404 \(HTTP 404\)/);
    await assert.rejects(fetchBlob(`https://a.test/${'x'.repeat(100)}`), /CORS headers.*/);
  });

  it('urlToDataUrl: fetches once, passes data URLs through, and clearCache forgets', async () => {
    network({ 'https://a.test/x.png': { body: 'X' } });
    assert.equal(await urlToDataUrl('data:,same'), 'data:,same');
    await urlToDataUrl('https://a.test/x.png');
    await urlToDataUrl('https://a.test/x.png');
    assert.equal(requests.length, 1);
    clearCache();
    await urlToDataUrl('https://a.test/x.png');
    assert.equal(requests.length, 2);
  });
});

describe('live demo', () => {
  it('docs/ has the current classic build (run `npm run docs` after changing src/)', () => {
    const built = readFileSync(new URL('../dist/toimage.global.js', import.meta.url), 'utf8');
    const docs = readFileSync(new URL('../docs/toimage.global.js', import.meta.url), 'utf8');
    assert.equal(docs, built);
  });
});
