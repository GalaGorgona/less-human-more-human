// Assisted check "Zoom 200% and text spacing" (criteria 1.4.4 and 1.4.12): the page is opened at the size a 200% browser zoom
// gives on a desktop (683 px wide) and with the WCAG text spacing applied, and compared with the normal page. Only what is
// new counts: text that gets cut off by its box, or text that now overlaps other text. It gathers evidence; the person decides.
import { slug } from './shots.js';

export const NORMAL = { width: 1366, height: 768 };
export const ZOOMED = { width: 683, height: 384 }; // 1366x768 at 200%
// The text spacing of criterion 1.4.12.
export const SPACING_CSS = '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }';
const MAX_ITEMS = 8;
const MAX_CANDIDATES = 600;

// Runs inside the page: text that is cut off by its box and text that overlaps other text.
function probeText(maxCandidates) {
  const cssPath = (el) => {
    const parts = [];
    for (let e = el, i = 0; e && e !== document.body && i < 3; e = e.parentElement, i++) {
      const cls = [...e.classList].filter((c) => !/\d{3,}/.test(c)).slice(0, 2).map((c) => `.${CSS.escape(c)}`).join('');
      parts.unshift(e.id && !/\d{3,}/.test(e.id) ? `${e.tagName.toLowerCase()}#${CSS.escape(e.id)}` : e.tagName.toLowerCase() + cls);
    }
    return parts.join(' > ');
  };
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
  const clipped = [];
  const boxes = [];
  const all = document.body ? [...document.body.querySelectorAll('*')] : [];
  for (const el of all.slice(0, 4000)) {
    if (!ownText(el)) continue;
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) continue;
    // Cut off: the box hides what does not fit (overflow hidden or clip) and the content is bigger than the box.
    if (/(hidden|clip)/.test(s.overflowX + s.overflowY) && (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2)) {
      clipped.push({ selector: cssPath(el), text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 80), html: el.outerHTML.slice(0, 160) });
    }
    if (boxes.length < maxCandidates && s.position !== 'fixed' && s.position !== 'sticky') {
      const doc = { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
      boxes.push({ el, selector: cssPath(el), doc, text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 60) });
    }
  }
  // Overlap: two text boxes that cover each other by a good part of the smaller one, and neither holds the other.
  const overlapped = [];
  for (let i = 0; i < boxes.length && overlapped.length < 30; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]; const b = boxes[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const w = Math.min(a.doc.x + a.doc.w, b.doc.x + b.doc.w) - Math.max(a.doc.x, b.doc.x);
      const h = Math.min(a.doc.y + a.doc.h, b.doc.y + b.doc.h) - Math.max(a.doc.y, b.doc.y);
      if (w <= 2 || h <= 2) continue;
      if ((w * h) / Math.min(a.doc.w * a.doc.h, b.doc.w * b.doc.h) < 0.3) continue;
      overlapped.push({ selector: a.selector, other: b.selector, text: a.text, otherText: b.text });
    }
  }
  return { clipped, overlapped };
}

const keyOf = (item) => `${item.selector}|${item.other ?? ''}`;
const fresh = (state, baseline) => {
  const known = new Set([...baseline.clipped.map(keyOf), ...baseline.overlapped.map(keyOf)]);
  return { clipped: state.clipped.filter((i) => !known.has(keyOf(i))).slice(0, MAX_ITEMS), overlapped: state.overlapped.filter((i) => !known.has(keyOf(i))).slice(0, MAX_ITEMS) };
};

// { url, status: 'signs'|'no-signs'|'unable', zoom: { clipped[], overlapped[] }, spacing: { clipped[], overlapped[] }, screenshots: { zoom, spacing }, reason? }
export async function zoomPage(browser, url, { shots, timeout = 30_000 } = {}) {
  const out = { url, status: 'unable', zoom: { clipped: [], overlapped: [] }, spacing: { clipped: [], overlapped: [] }, screenshots: { zoom: null, spacing: null } };
  const context = await browser.newContext({ viewport: NORMAL, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage();
    const response = await page.goto(url, { waitUntil: 'load', timeout });
    if (response && response.status() >= 400) { out.reason = `http ${response.status()}`; return out; }
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    const baseline = await page.evaluate(probeText, MAX_CANDIDATES);

    await page.setViewportSize(ZOOMED);
    await page.waitForTimeout(250);
    out.zoom = fresh(await page.evaluate(probeText, MAX_CANDIDATES), baseline);
    if (shots?.enabled && (out.zoom.clipped.length || out.zoom.overlapped.length)) {
      await markAndShoot(page, out.zoom, `zoom-${slug(url)}.jpg`, shots).then((f) => { out.screenshots.zoom = f; });
    }

    await page.setViewportSize(NORMAL);
    await page.addStyleTag({ content: SPACING_CSS });
    await page.waitForTimeout(250);
    out.spacing = fresh(await page.evaluate(probeText, MAX_CANDIDATES), baseline);
    if (shots?.enabled && (out.spacing.clipped.length || out.spacing.overlapped.length)) {
      await markAndShoot(page, out.spacing, `spacing-${slug(url)}.jpg`, shots).then((f) => { out.screenshots.spacing = f; });
    }
    const any = (s) => s.clipped.length || s.overlapped.length;
    out.status = any(out.zoom) || any(out.spacing) ? 'signs' : 'no-signs';
  } catch (err) {
    out.reason = err.message.split('\n')[0];
  } finally {
    await context.close().catch(() => {});
  }
  return out;
}

async function markAndShoot(page, found, file, shots) {
  await page.evaluate((selectors) => {
    for (const sel of selectors) { try { const el = document.querySelector(sel); if (el) el.style.setProperty('outline', '3px solid red', 'important'); } catch { /* ignore */ } }
  }, [...found.clipped, ...found.overlapped].map((i) => i.selector));
  const size = await page.evaluate(() => ({ w: Math.max(innerWidth, document.documentElement.scrollWidth), h: Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0) }));
  const buffer = await page.screenshot({ type: 'jpeg', quality: 55, fullPage: true, clip: { x: 0, y: 0, width: Math.min(size.w, 1400), height: Math.min(size.h, 2400) } }).catch(() => null);
  return buffer ? (await shots.save(file, buffer)) ?? null : null;
}
