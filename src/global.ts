/**
 * Classic <script> build: `<script src="https://cdn.jsdelivr.net/npm/toimage@1"></script>` defines `window.toimage`.
 * To convert HTML elements too, add html2shot's script tag (it defines `window.html2shot`, which toimage uses).
 */
import toImage, { download, toBlob, toCanvas, toDataUrl, toImageBitmap, toJpeg, toPng, toWebp } from './index.js';

const api = { toImage, toBlob, toCanvas, toDataUrl, toPng, toJpeg, toWebp, toImageBitmap, download };
(window as unknown as { toimage: typeof api }).toimage = api;
