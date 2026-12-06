/** Output size and placement: pure math, no DOM. */

/** How the image fits a `width` × `height` box when both are given. */
export type Fit = 'contain' | 'cover' | 'fill' | 'inside';

export interface SizeOptions {
  /** Output width in CSS pixels. With only `width`, the height follows the aspect ratio. */
  width?: number;
  /** Output height in CSS pixels. With only `height`, the width follows the aspect ratio. */
  height?: number;
  /** How to fit a `width` × `height` box. Default `'contain'`. */
  fit?: Fit;
  /** Multiplies the output size. Default `1`. */
  scale?: number;
  /** Pixel density, e.g. `window.devicePixelRatio` for a sharp image on this screen. Default `1`. */
  pixelRatio?: number;
}

/** Where to draw, in output pixels. */
export interface Layout {
  canvasWidth: number;
  canvasHeight: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  /** True when the image was made smaller to stay within the browser's canvas limits. */
  scaledDown: boolean;
}

/** Browser canvas limits. Safari (including iOS) allows the smallest area. */
export interface Limits {
  side: number;
  area: number;
}
export const DEFAULT_LIMITS: Limits = { side: 16384, area: 16384 * 16384 };
export const SAFARI_LIMITS: Limits = { side: 16384, area: 4096 * 4096 };

const positive = (value: number | undefined, name: string): number | undefined => {
  if (value === undefined) return undefined;
  if (!(value > 0) || !Number.isFinite(value)) throw new RangeError(`toimage: ${name} must be a positive number`);
  return value;
};

/** Works out the canvas size and where the image goes on it. */
export function layout(
  naturalWidth: number,
  naturalHeight: number,
  options: SizeOptions = {},
  limits: Limits = DEFAULT_LIMITS,
): Layout {
  if (!(naturalWidth > 0 && naturalHeight > 0)) throw new Error('toimage: the input has no size (is it loaded?)');
  const width = positive(options.width, 'width');
  const height = positive(options.height, 'height');
  const k = (positive(options.scale, 'scale') ?? 1) * (positive(options.pixelRatio, 'pixelRatio') ?? 1);
  let cw = naturalWidth;
  let ch = naturalHeight;
  let dx = 0;
  let dy = 0;
  let dw = naturalWidth;
  let dh = naturalHeight;

  if (width && height) {
    const fit = options.fit ?? 'contain';
    if (fit === 'fill') {
      cw = dw = width;
      ch = dh = height;
    } else {
      const ratio =
        fit === 'cover'
          ? Math.max(width / naturalWidth, height / naturalHeight)
          : Math.min(width / naturalWidth, height / naturalHeight);
      dw = naturalWidth * ratio;
      dh = naturalHeight * ratio;
      if (fit === 'inside') {
        cw = dw;
        ch = dh;
      } else {
        cw = width;
        ch = height;
        dx = (width - dw) / 2;
        dy = (height - dh) / 2;
      }
    }
  } else if (width) {
    cw = dw = width;
    ch = dh = (naturalHeight * width) / naturalWidth;
  } else if (height) {
    ch = dh = height;
    cw = dw = (naturalWidth * height) / naturalHeight;
  }

  // Scale, then shrink if the browser could not create a canvas that big.
  let f = k;
  const fits = Math.min(limits.side / (cw * k), limits.side / (ch * k), Math.sqrt(limits.area / (cw * k * (ch * k))));
  const scaledDown = fits < 1;
  if (scaledDown) f *= fits;
  return {
    canvasWidth: Math.max(1, Math.floor(cw * f)),
    canvasHeight: Math.max(1, Math.floor(ch * f)),
    dx: dx * f,
    dy: dy * f,
    dw: dw * f,
    dh: dh * f,
    scaledDown,
  };
}

/** The image types every browser can write. */
export type ImageType = 'image/png' | 'image/jpeg' | 'image/webp';

/** The image type for a file name, from its extension. PNG when unknown. */
export function typeFromName(filename: string): ImageType {
  const ext = /\.([a-z0-9]+)$/i.exec(filename)?.[1]?.toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  return 'image/png';
}
