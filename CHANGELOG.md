# Changelog

All notable changes to toimage are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [semantic versioning](https://semver.org/).

## [1.0.0] - 2026-12-06

First public release.

### Added

- `toImage(input, options?)` (also `toBlob`), `toPng`, `toJpeg`, `toWebp`, `toDataUrl`, `toCanvas`, `toImageBitmap` and `download(input, filename, options?)`.
- Inputs: `<svg>` elements and SVG markup, `<canvas>`, `OffscreenCanvas`, `ImageBitmap`, `ImageData`, `<img>`, `<video>` (current frame), `Blob`/`File`, and URLs (`https:`, relative, `data:`, `blob:`).
- Options: `type`, `quality`, `width`, `height`, `fit` (`contain`, `cover`, `fill`, `inside`), `scale`, `pixelRatio`, `backgroundColor` (white by default for JPEG).
- SVG on the page: computed styles and `currentColor` copied in, gradients/patterns/symbols defined elsewhere on the page copied in, `@font-face` fonts embedded.
- SVG: size worked out from attributes, `viewBox` or the 300 × 150 default; inline `width`/`height` styles ignored; external images, CSS `url()` files and sprite symbols inlined; files that can't load draw nothing; drawn at the final size so it stays sharp; Safari blank-first-draw workaround.
- `<img>` from another site is refetched with CORS instead of tainting the canvas, with a clear error when the server doesn't allow it.
- Outputs larger than the browser's canvas limit shrink to fit instead of coming out blank.
- `toimage/html`: HTML elements rendered by html2shot (optional peer dependency, loaded on first use). `window.html2shot` is used with the script tag.
- Classic `<script>` build defining `window.toimage`.
- About 5.5 kB minified and gzipped, zero dependencies, typed, safe to import during server-side rendering.
- Tests in Node.js, and in real Chromium and WebKit checking the actual pixels.

[1.0.0]: https://github.com/ckgiri/toimage/releases/tag/v1.0.0
