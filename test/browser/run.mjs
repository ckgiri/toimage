// Real-browser checks: every input type is converted and the actual pixels are read back.
// Chromium and WebKit, the classic <script> build, plus the toimage/html entry bundled with a stand-in html2shot.
// Run with `npm run test:browser`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { deflateSync } from 'node:zlib';
import { build } from 'esbuild';
import { chromium, webkit } from 'playwright-core';

const file = (path) => new URL(path, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const GLOBAL = readFileSync(file('../../dist/toimage.global.js'), 'utf8');

// toimage/html as an app would bundle it, with html2shot replaced by a stand-in that paints a red box.
const HTML_ENTRY = (
  await build({
    entryPoints: [file('../../dist/html.js')],
    bundle: true,
    format: 'iife',
    globalName: 'toimageHtml',
    write: false,
    alias: { html2shot: file('./html2shot-stub.mjs') },
  })
).outputFiles[0].text;

/** A solid-color PNG, written by hand so the tests need no image files. */
function png(width, height, [r, g, b, a]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'ascii');
    data.copy(out, 8);
    out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => [r, g, b, a]).flat())]);
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const RED = png(20, 10, [255, 0, 0, 255]);
const BLUE = png(8, 8, [0, 0, 255, 255]);
const SPRITE = `<svg xmlns="http://www.w3.org/2000/svg"><symbol id="dot" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#00ff00"/></symbol></svg>`;

/** Starts a local HTTP server; different ports are different origins. */
function serve(handler) {
  return new Promise((resolve) => {
    const server = createServer(handler).listen(0, '127.0.0.1', () =>
      resolve({ server, origin: `http://127.0.0.1:${server.address().port}` }),
    );
  });
}
const cdn = await serve((req, res) => {
  res.writeHead(200, { 'content-type': 'image/png', 'access-control-allow-origin': '*' });
  res.end(req.url === '/blue.png' ? BLUE : RED);
});
const nocors = await serve((req, res) => {
  res.writeHead(200, { 'content-type': 'image/png' });
  res.end(RED);
});
const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<style>
  body { margin: 0; color: #0000ff; }
  .styled circle { fill: #ff0000; }
  .inherit { color: #00ff00; }
</style>
<script>window.CDN = "${cdn.origin}"; window.NOCORS = "${nocors.origin}";</script>
<script>${GLOBAL}</script>
<script>${HTML_ENTRY}</script>
</head><body>
<svg width="0" height="0" style="position:absolute">
  <defs><linearGradient id="grad"><stop offset="0" stop-color="#00ff00"/><stop offset="1" stop-color="#00ff00"/></linearGradient></defs>
  <symbol id="square" viewBox="0 0 10 10"><rect width="10" height="10" fill="#ff00ff"/></symbol>
</svg>
<svg id="styled" class="styled" width="40" height="20" viewBox="0 0 40 20"><circle cx="20" cy="10" r="10"/></svg>
<div class="inherit"><svg id="current" width="20" height="20"><rect width="20" height="20" fill="currentColor"/></svg></div>
<svg id="refs" width="40" height="20"><rect width="20" height="20" fill="url(#grad)"/><use href="#square" x="20" width="20" height="20"/></svg>
<svg id="sized" viewBox="0 0 10 10" style="width:60px;height:30px"><rect width="10" height="10" fill="#ff0000"/></svg>
<canvas id="canvas" width="200" height="100"></canvas>
<img id="same" src="/red.png">
<img id="cors" src="${cdn.origin}/red.png">
<img id="nocors" src="${nocors.origin}/red.png">
<div id="card" style="width:120px;height:60px;background:#ff0000">HTML</div>
</body></html>`;

const app = await serve((req, res) => {
  if (req.url === '/red.png') return res.writeHead(200, { 'content-type': 'image/png' }).end(RED);
  if (req.url === '/sprite.svg') return res.writeHead(200, { 'content-type': 'image/svg+xml' }).end(SPRITE);
  res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
});

let failures = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✔ ${name}`);
  } catch (error) {
    failures++;
    console.log(`  ✖ ${name}\n    ${String(error.message).split('\n').join('\n    ')}`);
  }
}

async function open(browserType) {
  const browser = await browserType.launch();
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  await page.goto(app.origin);
  await page.waitForFunction(() => [...document.images].every((img) => img.complete));
  await page.evaluate(() => {
    const ctx = document.getElementById('canvas').getContext('2d');
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(50, 25, 100, 50); // red in the middle, clear around it
    /** Reads an image (Blob or data URL): its size and the color at given points. */
    window.read = async (image, points = []) => {
      const blob = typeof image === 'string' ? await (await fetch(image)).blob() : image;
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      return {
        type: blob.type,
        width: bitmap.width,
        height: bitmap.height,
        at: points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]),
      };
    };
  });
  return { browser, page };
}

/** Whether a pixel is close to a color (antialiasing and color management move values slightly). */
const near = (actual, expected, tolerance = 40) =>
  actual.every((v, i) => Math.abs(v - expected[i]) <= tolerance) ||
  assert.fail(`pixel ${JSON.stringify(actual)} is not close to ${JSON.stringify(expected)}`);
const red = [255, 0, 0, 255];
const green = [0, 255, 0, 255];
const white = [255, 255, 255, 255];
const clear = [0, 0, 0, 0];

for (const [name, browserType] of [
  ['chromium', chromium],
  ['webkit', webkit],
]) {
  console.log(name);
  const { browser, page } = await open(browserType);
  const run = (fn, arg) => page.evaluate(fn, arg);

  await test('an <svg> styled by the page CSS keeps its look and size', async () => {
    const r = await run(async () =>
      read(await toimage.toImage(document.getElementById('styled')), [
        [20, 10],
        [1, 1],
      ]),
    );
    assert.deepEqual([r.width, r.height, r.type], [40, 20, 'image/png']);
    near(r.at[0], red);
    near(r.at[1], clear);
  });

  await test('currentColor comes from the page', async () => {
    const r = await run(async () => read(await toimage.toImage(document.getElementById('current')), [[10, 10]]));
    near(r.at[0], green);
  });

  await test('gradients and symbols defined elsewhere on the page are copied in', async () => {
    const r = await run(async () =>
      read(await toimage.toImage(document.getElementById('refs')), [
        [10, 10],
        [30, 10],
      ]),
    );
    near(r.at[0], green);
    near(r.at[1], [255, 0, 255, 255]);
  });

  await test('an <svg> sized by CSS is converted at the size it is shown', async () => {
    const r = await run(async () => read(await toimage.toImage(document.getElementById('sized')), [[30, 15]]));
    assert.deepEqual([r.width, r.height], [60, 30]);
    near(r.at[0], red);
  });

  await test('SVG markup: viewBox only, nothing at all, and a width option', async () => {
    const r = await run(async () => {
      const box = await read(await toimage.toImage('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 12"/>'));
      const none = await read(await toimage.toImage('<svg xmlns="http://www.w3.org/2000/svg"/>'));
      const wide = await read(
        await toimage.toImage(
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 12"><rect width="24" height="12" fill="red"/></svg>',
          { width: 480 },
        ),
        [[479, 239]],
      );
      return [box.width, box.height, none.width, none.height, wide.width, wide.height, wide.at[0]];
    });
    assert.deepEqual(r.slice(0, 6), [24, 12, 300, 150, 480, 240]);
    near(r[6], red);
  });

  await test('SVG stays sharp when scaled up (drawn at the final size)', async () => {
    const r = await run(async () =>
      read(
        await toimage.toImage(
          '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect x="5" width="5" height="10" fill="red"/></svg>',
          { scale: 20 },
        ),
        [
          [99, 100],
          [100, 100],
        ],
      ),
    );
    near(r.at[0], clear, 10); // just left of the edge: no blur bleeding over
    near(r.at[1], red, 10);
  });

  await test('external images, CSS files and sprite symbols inside SVG are inlined; blocked ones are skipped', async () => {
    const r = await run(async () => {
      const markup =
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="10">' +
        `<image href="${CDN}/red.png" width="10" height="10"/>` +
        `<image href="${NOCORS}/red.png" x="10" width="10" height="10"/>` +
        '<rect x="20" width="10" height="10" style="fill:url(#p)"/>' +
        `<defs><pattern id="p" width="10" height="10" patternUnits="userSpaceOnUse"><image href="${CDN}/blue.png" width="10" height="10"/></pattern></defs>` +
        '<use href="/sprite.svg#dot" x="30" width="10" height="10"/></svg>';
      return read(await toimage.toImage(markup), [
        [5, 5],
        [15, 5],
        [25, 5],
        [35, 5],
      ]);
    });
    near(r.at[0], red);
    near(r.at[1], clear);
    near(r.at[2], [0, 0, 255, 255]);
    near(r.at[3], green);
  });

  await test('canvas: PNG keeps transparency, JPEG gets a white background', async () => {
    const r = await run(async () => {
      const canvas = document.getElementById('canvas');
      const png = await read(await toimage.toPng(canvas), [
        [2, 2],
        [100, 50],
      ]);
      const jpeg = await read(await toimage.toJpeg(canvas, { quality: 0.9 }), [
        [2, 2],
        [100, 50],
      ]);
      const black = await read(await toimage.toJpeg(canvas, { backgroundColor: '#000' }), [[2, 2]]);
      return { png, jpeg, black };
    });
    assert.equal(r.png.type, 'image/png');
    near(r.png.at[0], clear);
    near(r.png.at[1], red);
    assert.equal(r.jpeg.type, 'image/jpeg');
    near(r.jpeg.at[0], white);
    near(r.jpeg.at[1], red);
    near(r.black.at[0], [0, 0, 0, 255]);
  });

  await test('fit: contain letterboxes, cover crops, fill stretches, inside shrinks', async () => {
    const r = await run(async () => {
      const canvas = document.getElementById('canvas');
      const box = { width: 50, height: 50 };
      return Promise.all(
        ['contain', 'cover', 'fill', 'inside'].map(async (fit) =>
          read(await toimage.toImage(canvas, { ...box, fit }), [
            [25, 5],
            [25, 25],
          ]),
        ),
      );
    });
    const [contain, cover, fill, inside] = r;
    assert.deepEqual([contain.width, contain.height], [50, 50]);
    near(contain.at[0], clear); // letterbox above the image
    near(contain.at[1], red);
    assert.deepEqual([cover.width, cover.height], [50, 50]);
    near(cover.at[1], red); // cropped to the middle
    assert.deepEqual([fill.width, fill.height], [50, 50]);
    assert.deepEqual([inside.width, inside.height], [50, 25]);
  });

  await test('scale and pixelRatio multiply the size', async () => {
    const r = await run(async () =>
      read(await toimage.toImage(document.getElementById('canvas'), { scale: 2, pixelRatio: 1.5 })),
    );
    assert.deepEqual([r.width, r.height], [600, 300]);
  });

  await test('<img>: same-origin, and cross-origin with CORS even without crossorigin=""', async () => {
    const r = await run(async () => ({
      same: await read(await toimage.toImage(document.getElementById('same')), [[5, 5]]),
      cors: await read(await toimage.toImage(document.getElementById('cors')), [[5, 5]]),
    }));
    assert.deepEqual([r.same.width, r.same.height], [20, 10]);
    near(r.same.at[0], red);
    near(r.cors.at[0], red);
  });

  await test('<img> from a site without CORS: a clear error instead of a broken canvas', async () => {
    const message = await run(() =>
      toimage.toImage(document.getElementById('nocors')).then(
        () => 'no error',
        (e) => e.message,
      ),
    );
    assert.match(message, /without CORS headers.*crossorigin="anonymous"/);
  });

  await test('ImageData, ImageBitmap, OffscreenCanvas, Blob, SVG Blob, URL and data URL', async () => {
    const r = await run(async () => {
      const data = new ImageData(new Uint8ClampedArray([255, 0, 0, 255, 255, 0, 0, 255]), 2, 1);
      const bitmap = await createImageBitmap(data);
      // Not every browser build has OffscreenCanvas; a 3 × 3 canvas stands in for it there.
      const offscreen =
        typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(3, 3) : document.createElement('canvas');
      offscreen.width = offscreen.height = 3;
      const o = offscreen.getContext('2d');
      o.fillStyle = '#ff0000';
      o.fillRect(0, 0, 3, 3);
      const pngBlob = await (await fetch('/red.png')).blob();
      const svgBlob = new Blob([
        '<svg xmlns="http://www.w3.org/2000/svg" width="7" height="7"><rect width="7" height="7" fill="red"/></svg>',
      ]);
      const dataUrl = await toimage.toPng(pngBlob);
      const results = await Promise.all(
        [data, bitmap, offscreen, pngBlob, svgBlob, `${CDN}/red.png`, dataUrl].map(async (input) =>
          read(await toimage.toImage(input), [[1, 0]]),
        ),
      );
      return results.map((x) => [x.width, x.height, x.at[0]]);
    });
    const sizes = r.map(([w, h]) => [w, h]);
    assert.deepEqual(sizes, [
      [2, 1],
      [2, 1],
      [3, 3],
      [20, 10],
      [7, 7],
      [20, 10],
      [20, 10],
    ]);
    for (const [, , pixel] of r) near(pixel, red);
  });

  await test('WebP where the browser can encode it (PNG otherwise)', async () => {
    const type = await run(async () => (await read(await toimage.toWebp(document.getElementById('canvas')))).type);
    if (name === 'chromium') assert.equal(type, 'image/webp');
    else assert.ok(['image/webp', 'image/png'].includes(type), type);
  });

  await test('huge outputs shrink to fit the canvas limits instead of failing', async () => {
    const r = await run(async () => read(await toimage.toImage(document.getElementById('canvas'), { scale: 200 })));
    assert.ok(r.width <= 16384 && r.width * r.height <= 16384 * 16384, `${r.width}x${r.height}`);
    assert.equal(Math.round(r.width / r.height), 2);
  });

  await test('HTML elements: a clear error without html2shot, rendered with it', async () => {
    const r = await run(async () => {
      const card = document.getElementById('card');
      const error = await toimage.toImage(card).then(
        () => 'no error',
        (e) => e.message,
      );
      const viaEntry = await read(await toimageHtml.toImage(card, { width: 240 }), [[10, 10]]);
      window.html2shot = { toCanvas: (el, o) => toimageHtml.toCanvas(el, o) }; // the script-tag way
      const viaGlobal = await read(await toimage.toImage(card), [[10, 10]]);
      delete window.html2shot;
      return { error, viaEntry, viaGlobal, calls: window.html2shotCalls };
    });
    assert.match(r.error, /npm install html2shot/);
    assert.deepEqual([r.viaEntry.width, r.viaEntry.height], [240, 120]);
    near(r.viaEntry.at[0], red);
    assert.deepEqual([r.viaGlobal.width, r.viaGlobal.height], [120, 60]);
    assert.deepEqual(
      r.calls[0],
      { scale: 2, backgroundColor: null, width: 120, height: 60 },
      'what html2shot is asked for',
    );
  });

  await test('download() saves a file with the type from its name', async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      run(() => toimage.download(document.getElementById('canvas'), 'chart.jpg')),
    ]);
    assert.equal(download.suggestedFilename(), 'chart.jpg');
    const bytes = readFileSync(await download.path());
    assert.deepEqual([...bytes.subarray(0, 3)], [0xff, 0xd8, 0xff], 'a JPEG file');
  });

  await test('things it cannot convert get a clear error', async () => {
    const messages = await run(async () =>
      Promise.all(
        [{}, document.querySelector('#styled circle'), '<svg><g></svg>'].map((input) =>
          toimage.toImage(input).then(
            () => 'no error',
            (e) => e.message,
          ),
        ),
      ),
    );
    assert.match(messages[0], /can't convert this value/);
    assert.match(messages[1], /pass the <svg> element/);
    assert.match(messages[2], /not valid XML/);
  });

  await browser.close();
}

for (const { server } of [app, cdn, nocors]) server.close();
if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nall passed');
