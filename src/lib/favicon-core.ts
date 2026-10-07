import { deflateSync } from "node:zlib";

export const FAVICON_SIZE = 64;

export const googleFaviconUrl = (domain: string) =>
  `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${domain}&size=${FAVICON_SIZE}`;

// Shared default icons can sit in browser + CDN caches; custom icons belong to
// one user and must never be stored by a shared cache. Fallbacks expire quickly
// so a domain whose icon becomes reachable recovers without a cache bust.
export const CACHE_DEFAULT = "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000";
export const CACHE_CUSTOM = "private, max-age=86400";
export const CACHE_FALLBACK = "public, max-age=3600, s-maxage=3600";

const HOSTNAME_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?::\d{1,5})?$/;

/** Lowercased hostname (optionally with port), or null when the route param
 *  isn't something we should forward to the upstream favicon service. */
export function normalizeDomain(raw: string): string | null {
  let d: string;
  try {
    d = decodeURIComponent(raw).trim().toLowerCase();
  } catch {
    return null;
  }
  d = d.replace(/\.$/, "");
  return HOSTNAME_RE.test(d) ? d : null;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function isPng(buf: Uint8Array): boolean {
  if (buf.length < PNG_SIGNATURE.length) return false;
  return PNG_SIGNATURE.every((b, i) => buf[i] === b);
}

/** Same hue derivation as the client letter placeholder in `favicon.tsx`. */
export function domainHue(domain: string): number {
  let hash = 0;
  for (let i = 0; i < domain.length; i++) {
    hash = domain.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash) % 360;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] :
    h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const fallbackCache = new Map<number, Buffer>();

/** A rounded square in the domain's hue with a light globe ring — rendered in
 *  pure JS so the fallback never depends on sharp, fonts, or the network. */
export function fallbackFaviconPng(domain: string): Buffer {
  const hue = domainHue(domain);
  const cached = fallbackCache.get(hue);
  if (cached) return cached;

  const size = FAVICON_SIZE;
  const [r, g, b] = hslToRgb(hue, 0.3, 0.35);
  const radius = size * 0.2;
  const center = (size - 1) / 2;
  const ringOuter = size * 0.3;
  const ringInner = ringOuter - size * 0.07;

  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const dx = Math.max(radius - x, 0, x - (size - 1 - radius));
      const dy = Math.max(radius - y, 0, y - (size - 1 - radius));
      const inside = dx * dx + dy * dy <= radius * radius;
      const dist = Math.hypot(x - center, y - center);
      const ring = dist <= ringOuter && (dist >= ringInner || Math.abs(x - center) < size * 0.035 || Math.abs(y - center) < size * 0.035);
      const o = row + 1 + x * 4;
      if (!inside) continue;
      raw[o] = ring ? 235 : r;
      raw[o + 1] = ring ? 235 : g;
      raw[o + 2] = ring ? 240 : b;
      raw[o + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const png = Buffer.concat([
    Buffer.from(PNG_SIGNATURE),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  fallbackCache.set(hue, png);
  return png;
}

/** Normalizes any upstream image to PNG. Returns null when it can't. */
export async function toPng(buf: Buffer): Promise<Buffer | null> {
  if (isPng(buf)) return buf;
  if (buf.length === 0) return null;
  try {
    const sharp = (await import("sharp")).default;
    return await sharp(buf).resize(FAVICON_SIZE, FAVICON_SIZE, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  } catch {
    return null;
  }
}
