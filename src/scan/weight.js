// Page weight (CLAUDE.md, section 9): what the page transferred, by type, with third parties and the heaviest requests.
import { isThirdParty, registrableDomain } from './thirdParties.js';

const TYPE_OF = { image: 'images', script: 'scripts', font: 'fonts', stylesheet: 'css' };
export const WEIGHT_TYPES = ['images', 'scripts', 'fonts', 'css', 'other'];
const TOP = 5;
const MAX_IMAGES = 12;
export const LEGACY_IMAGE = /^image\/(jpeg|jpg|png|gif|bmp)/i;
export const LEGACY_MIN_BYTES = 100 * 1024; // below this, a modern format barely matters
export const OVERSIZED_RATIO = 1.5; // image wider than what is shown (times the screen density)
export const OVERSIZED_MIN_BYTES = 50 * 1024;

// Starts listening to the requests of a page. Call before navigating; finish() waits for the sizes.
export function collectRequests(page) {
  const items = [];
  const pending = [];
  page.on('requestfinished', (request) => {
    const url = request.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    pending.push((async () => {
      try {
        const [response, sizes] = await Promise.all([request.response(), request.sizes()]);
        items.push({
          url, type: request.resourceType(), status: response?.status() ?? null,
          contentType: (response?.headers()['content-type'] ?? '').split(';')[0],
          bytes: Math.max(0, sizes.responseBodySize) + Math.max(0, sizes.responseHeadersSize),
        });
      } catch { /* a request that cannot be measured is left out */ }
    })());
  });
  return { finish: async () => { await Promise.all(pending); return items; } };
}

// In the page: the images that are shown, with their real and displayed size.
export function probeImages(max) {
  const dpr = window.devicePixelRatio || 1;
  return [...document.images]
    .filter((img) => img.currentSrc && !img.currentSrc.startsWith('data:'))
    .map((img) => {
      const r = img.getBoundingClientRect();
      return { url: img.currentSrc, naturalWidth: img.naturalWidth, shownWidth: Math.round(r.width), dpr, hidden: r.width === 0 || r.height === 0 };
    })
    .slice(0, max);
}

// Joins requests and image sizes into the weight of one page in one viewport.
export function summariseRequests(requests, images, pageUrl) {
  const siteHost = new URL(pageUrl).hostname;
  const byType = Object.fromEntries(WEIGHT_TYPES.map((t) => [t, { bytes: 0, requests: 0 }]));
  const third = new Map();
  let total = 0;
  for (const r of requests) {
    const type = TYPE_OF[r.type] ?? 'other';
    byType[type].bytes += r.bytes;
    byType[type].requests++;
    total += r.bytes;
    if (isThirdParty(r.url, siteHost)) {
      const domain = registrableDomain(new URL(r.url).hostname);
      const t = third.get(domain) ?? { domain, bytes: 0, requests: 0, scriptBytes: 0 };
      t.bytes += r.bytes;
      t.requests++;
      if (type === 'scripts') t.scriptBytes += r.bytes;
      third.set(domain, t);
    }
  }
  const byUrl = new Map(requests.map((r) => [r.url, r]));
  const imageInfo = images.filter((i) => byUrl.has(i.url)).map((i) => {
    const req = byUrl.get(i.url);
    const needed = i.shownWidth * i.dpr;
    return {
      url: i.url, bytes: req.bytes, contentType: req.contentType, naturalWidth: i.naturalWidth, shownWidth: i.shownWidth,
      legacyFormat: LEGACY_IMAGE.test(req.contentType) && req.bytes >= LEGACY_MIN_BYTES,
      oversized: !i.hidden && needed > 0 && i.naturalWidth > needed * OVERSIZED_RATIO && req.bytes >= OVERSIZED_MIN_BYTES,
    };
  }).sort((a, b) => b.bytes - a.bytes).slice(0, MAX_IMAGES);
  const thirdList = [...third.values()].sort((a, b) => b.bytes - a.bytes);
  return {
    totalBytes: total,
    requests: requests.length,
    byType,
    thirdParty: thirdList,
    thirdPartyBytes: thirdList.reduce((n, x) => n + x.bytes, 0),
    heaviest: [...requests].sort((a, b) => b.bytes - a.bytes).slice(0, TOP).map((r) => ({ url: r.url, type: TYPE_OF[r.type] ?? 'other', bytes: r.bytes })),
    images: imageInfo,
  };
}
