<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ckgiri/toimage/main/assets/logo-dark.svg">
  <img src="https://raw.githubusercontent.com/ckgiri/toimage/main/assets/logo.svg" alt="toimage logo" width="96" height="96">
</picture>

# toimage

### Turn anything on a web page into an image

SVG, canvas, `<img>`, video frames, Blobs, URLs and (with html2shot) HTML elements, to PNG, JPEG or WebP.<br>
Any size, sharp, one call. Runs in the browser; nothing is uploaded.

[![npm version](https://img.shields.io/npm/v/toimage?color=cb3837&logo=npm)](https://www.npmjs.com/package/toimage)
![Size](https://img.shields.io/badge/gzipped-5.5%20kB-brightgreen)
![Zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

**SVG to PNG** · **canvas to Blob** · **resize** · **sharp at any scale** · **one script tag** · **typed**

[**Live demo**](https://ckgiri.github.io/toimage/) · [Quick start](#-quick-start) · [What it handles](#-what-it-handles) · [API](#-api) · [Options](#%EF%B8%8F-options) · [HTML elements](#-html-elements) · [Script tag](#-script-tag) · [FAQ](#-faq) · [Sponsor](#-sponsors)

⭐ **Star this repo** to follow new releases &nbsp;·&nbsp; 🐛 **[Found a bug?](https://github.com/ckgiri/toimage/issues/new)** &nbsp;·&nbsp; 💖 **[Sponsor the project](#-sponsors)**

</div>

---

## What is toimage?

toimage is a small JavaScript library that turns whatever is on a web page into an image file, in the browser. Pass it an SVG, a canvas, an `<img>`, a video, a Blob or a URL and get back a PNG, JPEG or WebP at the size you want, as a data URL, a Blob or a canvas. Add [html2shot](https://github.com/html2shot/html2shot) and it does HTML elements too. Nothing is uploaded, and there are no dependencies.

## Why toimage?

Turning an SVG or a canvas into a PNG sounds like one line, but in practice it's a dozen: load it into an `Image`, wait for it, size a canvas for high-density screens, draw, then wrap `toBlob`'s callback in a promise. Then the edge cases appear: an SVG without a width renders at 300×150, its web fonts are missing, an image from another site taints the canvas, a JPEG's transparent areas turn black. toimage handles all of that behind one call, so the image comes out sharp and the right size.

## 🚀 Quick start

```sh
npm install toimage
```

```js
import { toImage, toPng, download } from 'toimage';

const blob = await toImage(document.querySelector('svg')); // a PNG Blob
const url = await toPng(canvas, { width: 400 }); // a data URL, 400px wide, aspect ratio kept
await download(chart, 'chart.jpg', { scale: 2 }); // saves a JPEG at twice the size
```

One function for every input. You don't need to know whether you have an SVG, a canvas or a Blob.

## 🎯 What it handles

Converting "just an SVG" or "just a canvas" has a surprising number of traps. toimage takes care of them:

| Input                    | The trap                                                              | toimage                                                                             |
| ------------------------ | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `<svg>` on the page      | Page CSS (`.chart rect { fill: … }`) and `currentColor` disappear     | Copies the computed styles in                                                       |
| `<svg>` on the page      | `fill="url(#gradient)"` or `<use href="#icon">` defined elsewhere     | Copies the gradients, patterns and symbols it points to                             |
| `<svg>` on the page      | Web fonts don't load inside an image                                  | Embeds the `@font-face` fonts its text uses                                         |
| SVG (any)                | No `width`/`height`, or only a `viewBox`, or `style="width:100%"`     | Works out the size the way browsers do (attributes, viewBox, 300 × 150)             |
| SVG (any)                | External `<image>`, CSS `url()` and sprite files can't load in images | Inlines them as data URLs; anything that can't load draws nothing (no broken icons) |
| SVG (any)                | Scaling up a rendered SVG makes it blurry                             | Draws the SVG at the final size, so it stays sharp at any scale                     |
| SVG (any)                | Safari paints SVGs with embedded images blank the first time          | Warms the image up before drawing                                                   |
| `<img>` from another CDN | Drawing it makes the canvas unreadable ("tainted")                    | Refetches it with CORS; a clear error if the server doesn't allow it                |
| `<img>`, `<video>`       | Not loaded yet                                                        | Waits for it                                                                        |
| Canvas, ImageData…       | Each has its own API                                                  | One call for canvas, OffscreenCanvas, ImageBitmap, ImageData, Blob, File and URLs   |
| JPEG                     | Transparent areas turn black                                          | White background by default                                                         |
| Huge outputs             | The browser silently gives a blank canvas past its size limit         | Shrinks to the largest size the browser allows (smaller on Safari and iOS)          |

About 5.5 kB minified and gzipped, no dependencies, typed, safe to import during server-side rendering, and tested in real Chromium and WebKit on every change by reading back the actual pixels.

## 📚 API

Every function takes any [input](#inputs) and the same [options](#%EF%B8%8F-options).

| Function                              | Returns                                                                      |
| ------------------------------------- | ---------------------------------------------------------------------------- |
| `toImage(input, options?)`            | `Promise<Blob>`: PNG unless `type` says otherwise (also the default export)  |
| `toBlob(input, options?)`             | The same as `toImage`                                                        |
| `toPng(input, options?)`              | `Promise<string>`: a PNG data URL                                            |
| `toJpeg(input, options?)`             | `Promise<string>`: a JPEG data URL                                           |
| `toWebp(input, options?)`             | `Promise<string>`: a WebP data URL                                           |
| `toDataUrl(input, options?)`          | `Promise<string>`: a data URL of `type`                                      |
| `toCanvas(input, options?)`           | `Promise<HTMLCanvasElement>`                                                 |
| `toImageBitmap(input, options?)`      | `Promise<ImageBitmap>`                                                       |
| `download(input, filename, options?)` | Saves the file. The type comes from the extension (`.png`, `.jpg`, `.webp`). |

### Inputs

- `<svg>` element (on the page or not), or SVG markup as a string
- `<canvas>`, `OffscreenCanvas`, `ImageBitmap`, `ImageData`
- `<img>` (also SVG images and `srcset`: it uses the image the browser picked), `<video>` (the current frame)
- `Blob` and `File` (any image type the browser can decode, and SVG)
- A URL string: `https://…`, `/relative.png`, `data:…` or `blob:…` (other sites need CORS headers)
- Any other element (a `<div>`, a card, a chart's container): see [HTML elements](#-html-elements)

## ⚙️ Options

```js
toImage(input, {
  type: 'image/png', // 'image/png' | 'image/jpeg' | 'image/webp'
  quality: 0.92, // JPEG and WebP, 0 to 1
  width: 800, // output width in CSS pixels; height follows the aspect ratio
  height: 600, // output height; with both, see `fit`
  fit: 'contain', // 'contain' | 'cover' | 'fill' | 'inside'
  scale: 2, // multiply the output size
  pixelRatio: window.devicePixelRatio, // pixel density; multiplies like scale
  backgroundColor: '#fff', // fill behind the image; JPEG defaults to white, `null` keeps it clear
});
```

**`fit`, when both `width` and `height` are set** (like CSS `object-fit`):

| `fit`       | Output size    | The image                                  |
| ----------- | -------------- | ------------------------------------------ |
| `'contain'` | width × height | Fits inside, centered, with empty bars     |
| `'cover'`   | width × height | Fills the box, the edges are cropped       |
| `'fill'`    | width × height | Stretched to the box                       |
| `'inside'`  | Up to the box  | Fits inside, and the output is just as big |

**Examples:**

```js
await toImage(svg, { scale: 3 }); // a 3× PNG for a retina screen or print
await toJpeg(photoBlob, { width: 1200, quality: 0.8 }); // a smaller JPEG to upload
await toImage(canvas, { width: 256, height: 256, fit: 'cover' }); // a square thumbnail
await toWebp('/hero.png', { width: 640 }); // a WebP from a URL
```

## 🧩 HTML elements

Turning a `<div>` into an image means rendering HTML and CSS, which is a much bigger job. toimage hands it to
[html2shot](https://www.npmjs.com/package/html2shot), which is loaded only when you convert an HTML element:

```sh
npm install toimage html2shot
```

```js
import { toPng } from 'toimage/html'; // the same API, plus HTML elements

const url = await toPng(document.querySelector('.card'), { scale: 2 });
```

With the plain `toimage` import, converting an HTML element throws an error that says what to install, so apps that only convert SVG and canvases never download the HTML renderer.

## 🏷️ Script tag

```html
<script src="https://cdn.jsdelivr.net/npm/toimage@1"></script>
<script>
  toimage.download(document.querySelector('svg'), 'chart.png', { scale: 2 });
</script>
```

The script defines `window.toimage` with all the functions above. For HTML elements, also add html2shot's script tag; toimage uses `window.html2shot` when it is there.

## 🧩 Frameworks

**React**

```jsx
import { useRef } from 'react';
import { download } from 'toimage';

export function Chart() {
  const svg = useRef(null);
  return (
    <>
      <svg ref={svg} viewBox="0 0 100 50">
        {/* … */}
      </svg>
      <button onClick={() => download(svg.current, 'chart.png', { scale: 2 })}>Download PNG</button>
    </>
  );
}
```

**Vue**

```vue
<script setup>
import { ref } from 'vue';
import { download } from 'toimage';
const chart = ref(null);
</script>

<template>
  <svg ref="chart" viewBox="0 0 100 50"><!-- … --></svg>
  <button @click="download(chart, 'chart.png')">Download PNG</button>
</template>
```

**Svelte**

```svelte
<script>
  import { download } from 'toimage';
  let chart;
</script>

<svg bind:this={chart} viewBox="0 0 100 50"><!-- … --></svg>
<button on:click={() => download(chart, 'chart.png')}>Download PNG</button>
```

Chart libraries work the same way: pass the `<svg>` of SVG charts (Recharts, D3, Highcharts) or the `<canvas>` of canvas charts (Chart.js, ECharts).

## ❓ FAQ

**Why is my image from another site failing?**
Browsers don't let a page read pixels from another site unless that site allows it with CORS headers (`Access-Control-Allow-Origin`). toimage tries the CORS route for you; if the server doesn't allow it, you get an error saying so. Serve the image yourself, or from a CDN that sends the header.

**Is WebP supported everywhere?**
Reading WebP, yes. Writing it depends on the browser: one without a WebP encoder (some Safari versions) returns a PNG instead. Check `blob.type` if it matters.

**Why is the output smaller than I asked for?**
Browsers have a maximum canvas size (smallest on Safari and iOS, about 16.7 million pixels). Instead of giving you a blank image, toimage shrinks the output to the largest size that works.

**Does it work in Node.js?**
No: it uses the browser's own image decoding and drawing. It's safe to import during server-side rendering; call it in the browser.

**Text in my SVG uses the wrong font.**
Fonts from the page are embedded for an `<svg>` on the page, when the stylesheet can be read. Stylesheets from another site without CORS can't be read, so their fonts can't be embedded; for SVG markup strings, put an `@font-face` with the font file inside the SVG's `<style>`.

## 💖 Sponsors

toimage is free and always will be. Sponsorships pay for the time it takes to keep it working across browsers, support more inputs and formats, and answer issues quickly.

|                          | Who                                             | You get                                                                            |
| ------------------------ | ----------------------------------------------- | ---------------------------------------------------------------------------------- |
| ☕ **Individuals**       | Any amount, monthly or one-time                 | Our thanks, a sponsor badge on your GitHub profile, and your name in this README   |
| 🚀 **Companies**         | Teams whose products export images with toimage | Your logo in this README, with a link to your website                              |
| 🏛️ **Founding sponsors** | The first companies to back the project         | A large logo at the top of this README and the live demo, and a say in the roadmap |

**[Become a sponsor →](https://github.com/sponsors/ckgiri)**

_Be the first sponsor and your logo goes right here._

## 🛡️ Show your support

Using toimage in your project? Add the badge:

[![Images by toimage](https://img.shields.io/badge/images-toimage-c2410c)](https://github.com/ckgiri/toimage)

```md
[![Images by toimage](https://img.shields.io/badge/images-toimage-c2410c)](https://github.com/ckgiri/toimage)
```

## 📄 License

[MIT](LICENSE)
