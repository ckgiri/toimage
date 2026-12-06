// Types for the optional html2shot peer dependency, so toimage builds without it installed.
declare module 'html2shot' {
  export function toCanvas(
    element: Element,
    options?: { scale?: number; backgroundColor?: string | null; width?: number; height?: number },
  ): Promise<HTMLCanvasElement>;
}
