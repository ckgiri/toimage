# Contributing to toimage

Thanks for helping. Small, focused pull requests are the easiest to review.

## Good first contributions

- **An input that converts wrongly**: an SVG, image or canvas whose output doesn't look like the original. Attach the input (or a minimal version) and the browser and OS. A failing test in `test/browser/run.mjs` is even better.
- **A framework recipe** for the README: Angular, Solid, Qwik, Alpine.
- **A chart library recipe**: how to get the `<svg>` or `<canvas>` out of a specific library.

## Project layout

- `src/index.ts` is the public API: it works out what the input is and draws it.
- `src/layout.ts` does the size math (`width`, `height`, `fit`, `scale`, canvas limits).
- `src/svg.ts` sizes SVG and makes it self-contained (inlining files, references).
- `src/page.ts` handles an `<svg>` on the page: computed styles, outside references, web fonts.
- `src/html.ts` is the `toimage/html` entry, which renders HTML elements with html2shot.
- `src/global.ts` is the classic `<script>` build.
- `test/toimage.test.js` runs in Node.js with jsdom for the pure parts.
- `test/browser/run.mjs` runs in real Chromium and WebKit with Playwright and checks the actual pixels of every input type. `test/browser/html2shot-stub.mjs` stands in for html2shot there.
- `docs/` is the live demo at https://ckgiri.github.io/toimage/, served by GitHub Pages from the main branch. After changing `src/`, run `npm run docs` to update `docs/toimage.global.js`; a test fails when it is out of date.
- `scripts/size.mjs` fails the build if either bundle grows past its size limit.

## Setup

```sh
git clone https://github.com/ckgiri/toimage.git
cd toimage
npm install
npx playwright-core install chromium webkit   # once, for the browser tests
npm test
npm run test:browser
```

## Checks

`npm run check` runs lint, formatting, types, tests with coverage, the size limits and the package checks. CI also runs the browser tests.

## Rules of thumb

- No runtime dependencies. Check `npm run size` after a change.
- Every input type gets a real-browser test that reads back pixels, not just sizes.
- A file that can't be loaded should never fail the whole conversion: leave it out and keep going.
- Clear errors: say what went wrong and what to do about it.

## Releasing

Maintainers: bump the version in `package.json`, add a CHANGELOG entry, commit, then push a tag `vX.Y.Z`. The release workflow checks, publishes to npm and creates the GitHub release.
