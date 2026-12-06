/** Loading files and turning them into data URLs. */

/** Fetches a URL (with CORS) as a Blob. */
export async function fetchBlob(url: string): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(url, { mode: 'cors', credentials: 'same-origin' });
  } catch {
    throw new Error(`toimage: could not load ${short(url)}. Cross-origin files need CORS headers.`);
  }
  if (!response.ok) throw new Error(`toimage: could not load ${short(url)} (HTTP ${response.status})`);
  return response.blob();
}

/** A Blob as a base64 data URL. */
export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

const cache = new Map<string, Promise<string>>();

/** A URL as a data URL, fetched once per call to `toImage`. Data URLs are returned as they are. */
export function urlToDataUrl(url: string): Promise<string> {
  if (url.startsWith('data:')) return Promise.resolve(url);
  let pending = cache.get(url);
  if (!pending) {
    pending = fetchBlob(url).then(blobToDataUrl);
    cache.set(url, pending);
  }
  return pending;
}

/** Forgets fetched files, so the next conversion sees changes. */
export function clearCache(): void {
  cache.clear();
}

const short = (url: string) => (url.length > 80 ? `${url.slice(0, 77)}...` : url);
