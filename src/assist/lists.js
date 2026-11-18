// Lists to review (CLAUDE.md, 8.3): images with their alternative text, links with their text and destination,
// and the heading outline. The page gives the raw data; the signs are worked out here (so they can be tested without a browser).
import { createHash } from 'node:crypto';

const MAX_IMAGES = 300;
const MAX_LINKS = 400;
const MAX_HEADINGS = 200;
const THUMB_SIZE = 96;

// Generic link texts (Spanish, English, Catalan, Italian). Compared against the whole text.
const GENERIC_LINK = new RegExp(
  '^(' + [
    'leer m[aá]s', 'm[aá]s', 'm[aá]s informaci[oó]n', 'ver m[aá]s', 'saber m[aá]s', 'aqu[ií]', 'pincha aqu[ií]', 'haz clic aqu[ií]', 'clic aqu[ií]', 'clic', 'click', 'pulsa aqu[ií]', 'enlace', 'ver', 'ir',
    'read more', 'more', 'learn more', 'more info', 'more information', 'click here', 'here', 'click', 'link', 'this link', 'details', 'continue', 'go', 'view', 'see more',
    'llegir m[eé]s', 'm[eé]s', 'm[eé]s informaci[oó]', 'veure m[eé]s', 'aqu[ií]', 'clica aqu[ií]', 'fes clic aqu[ií]',
    'leggi tutto', 'leggi di pi[uù]', 'scopri di pi[uù]', 'di pi[uù]', 'qui', 'clicca qui', 'clic qui', 'maggiori informazioni', 'vai', 'dettagli',
  ].join('|') + ')[.…»>\\s]*$', 'i');

const FILENAME = /\.(jpe?g|png|gif|webp|svg|avif|bmp|tiff?)(\?.*)?$|^(img|image|dsc|photo|pic|screenshot)[_\-\s]?\d+|^\d{3,}$|[a-z0-9]+[_-][a-z0-9]+[_-][a-z0-9]+\.[a-z]{2,4}$/i;
const GENERIC_ALT = /^(image|imagen|imatge|immagine|foto|fotograf[ií]a|photo|picture|graphic|gr[aá]fico|icon|icono|icona|banner|logo)$|^(image|imagen|imatge|immagine|foto|photo|picture) (of|de|di)\b/i;

const norm = (s) => (s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const stripHash = (href) => { try { const u = new URL(href); u.hash = ''; return u.href.replace(/\/$/, ''); } catch { return href; } };

// Runs inside the page: the raw lists, only visible things.
export function probeLists(limits) {
  const visible = (el) => {
    if (el.closest('[hidden], [aria-hidden="true"]')) return false;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && (r.width > 0 || r.height > 0);
  };
  const cssPath = (node) => {
    const parts = [];
    for (let e = node, i = 0; e && e !== document.body && i < 3; e = e.parentElement, i++) {
      const cls = [...e.classList].filter((c) => !/\d{3,}/.test(c)).slice(0, 2).map((c) => `.${CSS.escape(c)}`).join('');
      parts.unshift(e.id && !/\d{3,}/.test(e.id) ? `${e.tagName.toLowerCase()}#${CSS.escape(e.id)}` : e.tagName.toLowerCase() + cls);
    }
    return parts.join(' > ');
  };
  const out = { images: [], links: [], headings: [] };

  document.querySelectorAll('[data-lhmh-img]').forEach((e) => e.removeAttribute('data-lhmh-img'));
  const imgs = [...document.querySelectorAll('img, [role="img"], input[type="image"]')].filter(visible);
  for (const el of imgs.slice(0, limits.images)) {
    const r = el.getBoundingClientRect();
    if (r.width < 8 && r.height < 8) continue; // tracking pixels
    const link = el.closest('a, button');
    const alt = el.tagName === 'IMG' || el.tagName === 'INPUT' ? el.getAttribute('alt') : el.getAttribute('aria-label');
    const index = out.images.length;
    el.setAttribute('data-lhmh-img', String(index));
    out.images.push({
      index, tag: el.tagName.toLowerCase(), src: el.currentSrc || el.getAttribute('src') || '', alt, decorative: el.getAttribute('role') === 'presentation' || el.getAttribute('role') === 'none',
      width: Math.round(r.width), height: Math.round(r.height), linkText: link ? (link.textContent || '').trim().slice(0, 80) : null,
      caption: el.closest('figure')?.querySelector('figcaption')?.textContent?.trim().slice(0, 120) ?? null, selector: cssPath(el),
    });
  }

  const as = [...document.querySelectorAll('a[href]')].filter(visible);
  for (const a of as.slice(0, limits.links)) {
    const img = a.querySelector('img[alt]');
    const text = (a.getAttribute('aria-label') || a.textContent || (img && img.getAttribute('alt')) || a.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    out.links.push({ text, href: a.href, selector: cssPath(a) });
  }

  const hs = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')].filter(visible);
  for (const h of hs.slice(0, limits.headings)) {
    const level = /^H[1-6]$/.test(h.tagName) ? Number(h.tagName[1]) : Number(h.getAttribute('aria-level')) || 2;
    const text = (h.textContent || '').replace(/\s+/g, ' ').trim();
    const hasName = !!text || !!h.querySelector('img[alt]:not([alt=""])') || !!h.getAttribute('aria-label');
    out.headings.push({ level, text: text.slice(0, 120), empty: !hasName, selector: cssPath(h) });
  }
  return out;
}

export const LIST_LIMITS = { images: MAX_IMAGES, links: MAX_LINKS, headings: MAX_HEADINGS };

// Signs for one image: missing alt, file name, generic word, too long, same text as the link or the caption.
export function imageFlags(img) {
  const flags = [];
  const alt = img.alt;
  if (alt === null || alt === undefined) {
    if (!img.decorative) flags.push('missing');
    return flags;
  }
  const text = alt.trim();
  if (!text) return flags; // alt="": decorative, on purpose
  if (FILENAME.test(text)) flags.push('filename');
  if (GENERIC_ALT.test(text)) flags.push('generic');
  if (text.length > 125) flags.push('long');
  if ((img.linkText && norm(img.linkText) === norm(text)) || (img.caption && norm(img.caption) === norm(text))) flags.push('duplicate');
  return flags;
}

export const isGenericLink = (text) => GENERIC_LINK.test(norm(text));

// Analyses the raw lists of one page.
export function analyseLists(raw) {
  const images = raw.images.map((i) => ({ ...i, flags: imageFlags(i) }));
  const links = raw.links.map((l) => ({ ...l, generic: isGenericLink(l.text), empty: !l.text }));
  // Same text, different destination.
  const destinations = new Map();
  for (const l of links) {
    if (!l.text || /^(mailto|tel|javascript):/i.test(l.href)) continue;
    const key = norm(l.text);
    if (!destinations.has(key)) destinations.set(key, new Set());
    destinations.get(key).add(stripHash(l.href));
  }
  for (const l of links) l.ambiguous = !!l.text && (destinations.get(norm(l.text))?.size ?? 0) > 1;

  const headings = [];
  let previous = 0;
  for (const h of raw.headings) {
    headings.push({ ...h, skipped: previous > 0 && h.level > previous + 1 });
    previous = h.level;
  }
  const outline = { noH1: raw.headings.length > 0 ? !raw.headings.some((h) => h.level === 1) : true, multipleH1: raw.headings.filter((h) => h.level === 1).length > 1, firstIsNotH1: raw.headings.length > 0 && raw.headings[0].level !== 1 };
  return {
    images, links, headings, outline,
    counts: {
      images: images.length, imagesFlagged: images.filter((i) => i.flags.length).length,
      links: links.length, linksGeneric: links.filter((l) => l.generic).length, linksAmbiguous: links.filter((l) => l.ambiguous).length, linksEmpty: links.filter((l) => l.empty).length,
      headings: headings.length, headingsSkipped: headings.filter((h) => h.skipped).length, headingsEmpty: headings.filter((h) => h.empty).length,
    },
  };
}

// Saves small thumbnails of the images (once per image across the whole scan). Same-origin images are drawn to a canvas;
// the rest are cut out of the page with a screenshot. Mutates the images, adding `thumb`.
export async function addThumbnails(page, images, shots) {
  for (const img of images) {
    if (!img.src && img.tag === 'img') continue;
    const key = img.src || `${img.selector}#${img.index}`;
    if (shots.hasThumb(key)) { img.thumb = await shots.thumb(key, '', null); continue; }
    if (!shots.thumbRoom()) break;
    const name = `${createHash('sha1').update(key).digest('hex').slice(0, 12)}.jpg`;
    let buffer = null;
    try {
      const b64 = await page.evaluate(([index, size]) => {
        const el = document.querySelector(`[data-lhmh-img="${index}"]`);
        if (!el || el.tagName !== 'IMG' || !el.complete || !el.naturalWidth) return null;
        const scale = Math.min(1, size / Math.max(el.naturalWidth, el.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(el.naturalWidth * scale));
        c.height = Math.max(1, Math.round(el.naturalHeight * scale));
        try { c.getContext('2d').drawImage(el, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.6).split(',')[1]; } catch { return null; }
      }, [img.index, THUMB_SIZE]);
      if (b64) buffer = Buffer.from(b64, 'base64');
      else {
        const handle = await page.$(`[data-lhmh-img="${img.index}"]`);
        if (handle) {
          await handle.scrollIntoViewIfNeeded({ timeout: 1000 }).catch(() => {});
          const box = await handle.boundingBox();
          if (box && box.width > 0 && box.height > 0) {
            const clip = { x: box.x, y: box.y, width: Math.min(box.width, 160), height: Math.min(box.height, 160) };
            buffer = await page.screenshot({ type: 'jpeg', quality: 50, clip }).catch(() => null);
          }
        }
      }
    } catch { buffer = null; }
    if (buffer) img.thumb = await shots.thumb(key, name, buffer);
  }
}
