// Fetches post images for the reading. Only the small variant on
// https://pbs.twimg.com, 4 MB at most, 8 seconds each. A failure only means
// the reading goes on without that image.

import { abortError } from './errors';
import { smallImageUrl } from './thread';
import type { FetchLike, ImageLoader } from './types';

export const IMAGE_MAX_BYTES = 4 * 1024 * 1024;
export const IMAGE_TIMEOUT_MS = 8000;

const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

async function readCapped(res: Response, max: number): Promise<Uint8Array> {
  if (!res.body) {
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > max) throw new Error('Image too large.');
    return bytes;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      throw new Error('Image too large.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function createImageLoader(fetchImpl: FetchLike = (input, init) => fetch(input, init)): ImageLoader {
  return async (url, signal) => {
    const safe = smallImageUrl(url);
    if (!safe) throw new Error('Not an X image.');
    if (signal?.aborted) throw abortError();
    const timeout = AbortSignal.timeout(IMAGE_TIMEOUT_MS);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      const res = await fetchImpl(safe, { signal: combined, redirect: 'follow', headers: { accept: 'image/*' } });
      if (!res.ok) throw new Error(`Image request failed (HTTP ${res.status}).`);
      // A redirect must not take the fetch off X's image host.
      if (res.url && !smallImageUrl(res.url)) throw new Error('Image redirected off pbs.twimg.com.');
      const mediaType = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (!TYPES.has(mediaType)) throw new Error('Not an image.');
      if (Number(res.headers.get('content-length') ?? 0) > IMAGE_MAX_BYTES) throw new Error('Image too large.');
      const bytes = await readCapped(res, IMAGE_MAX_BYTES);
      return { mediaType, data: Buffer.from(bytes).toString('base64') };
    } catch (error) {
      if (signal?.aborted) throw abortError();
      throw error;
    }
  };
}
