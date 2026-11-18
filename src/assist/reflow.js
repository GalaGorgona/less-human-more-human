// Assisted check "Reflow at 320 px" (CLAUDE.md, 8.3, criterion 1.4.10): opens the page 320 px wide, detects horizontal
// scroll and which elements stick out, and takes a screenshot with them marked. It gathers evidence; the person decides.
import { slug } from './shots.js';

export const REFLOW_WIDTH = 320;
const MAX_OFFENDERS = 10;
const SHOT_MAX_HEIGHT = 2400;

// Runs inside the page.
function probeOverflow(width) {
  const doc = document.documentElement;
  const scrollWidth = Math.max(doc.scrollWidth, document.body?.scrollWidth ?? 0);
  const cssPath = (el) => {
    const parts = [];
    for (let e = el, i = 0; e && e !== document.body && i < 3; e = e.parentElement, i++) {
      const cls = [...e.classList].filter((c) => !/\d{3,}/.test(c)).slice(0, 2).map((c) => `.${CSS.escape(c)}`).join('');
      parts.unshift((e.id && !/\d{3,}/.test(e.id) ? `${e.tagName.toLowerCase()}#${CSS.escape(e.id)}` : e.tagName.toLowerCase() + cls));
    }
    return parts.join(' > ');
  };
  const clipped = (el) => {
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(hidden|auto|scroll|clip)/.test(s.overflowX) && p.getBoundingClientRect().right <= width + 1) return true;
    }
    return false;
  };
  const sticking = [];
  for (const el of document.body ? document.body.querySelectorAll('*') : []) {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || s.position === 'fixed') continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.right > width + 1 || r.left < -1) if (!clipped(el)) sticking.push(el);
  }
  // Only the outermost ones: an element inside another one that sticks out is the same problem.
  const outer = sticking.filter((el) => !sticking.some((o) => o !== el && o.contains(el)));
  const EXCEPTION = /^(TABLE|IMG|VIDEO|IFRAME|CANVAS|PRE|SVG|OBJECT|EMBED)$/i;
  const offenders = outer
    .map((el) => {
      const r = el.getBoundingClientRect();
      return {
        selector: cssPath(el), tag: el.tagName.toLowerCase(), overshoot: Math.round(Math.max(r.right - width, -r.left)),
        exception: EXCEPTION.test(el.tagName) || !!el.closest('table, pre'), html: el.outerHTML.slice(0, 200),
      };
    })
    .sort((a, b) => b.overshoot - a.overshoot)
    .slice(0, 10);
  return {
    horizontalScroll: scrollWidth > width + 1, scrollWidth, height: Math.max(doc.scrollHeight, document.body?.scrollHeight ?? 0),
    offenders, offenderCount: outer.length,
  };
}

// Returns { url, status: 'signs'|'no-signs'|'unable', horizontalScroll, scrollWidth, offenders, screenshot, reason? }.
export async function reflowPage(browser, url, { shots, timeout = 30_000 } = {}) {
  const out = { url, status: 'unable', horizontalScroll: false, scrollWidth: 0, offenders: [], offenderCount: 0, screenshot: null };
  const context = await browser.newContext({ viewport: { width: REFLOW_WIDTH, height: 568 }, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage();
    const response = await page.goto(url, { waitUntil: 'load', timeout });
    if (response && response.status() >= 400) { out.reason = `http ${response.status()}`; return out; }
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    const info = await page.evaluate(probeOverflow, REFLOW_WIDTH);
    Object.assign(out, { horizontalScroll: info.horizontalScroll, scrollWidth: info.scrollWidth, offenders: info.offenders, offenderCount: info.offenderCount });
    // Mark the offenders in red, then take one screenshot of the page (capped in height).
    if (shots?.enabled) {
      await page.evaluate((selectors) => {
        for (const sel of selectors) { try { const el = document.querySelector(sel); if (el) el.style.setProperty('outline', '3px solid red', 'important'); } catch { /* ignore */ } }
      }, info.offenders.map((o) => o.selector));
      const buffer = await page.screenshot({
        type: 'jpeg', quality: 55, fullPage: true,
        clip: { x: 0, y: 0, width: Math.min(Math.max(info.scrollWidth, REFLOW_WIDTH), 900), height: Math.min(info.height, SHOT_MAX_HEIGHT) },
      }).catch(() => null);
      if (buffer) out.screenshot = await shots.save(`reflow-${slug(url)}.jpg`, buffer);
    }
    out.status = info.horizontalScroll || info.offenders.some((o) => !o.exception) ? 'signs' : 'no-signs';
  } catch (err) {
    out.reason = err.message.split('\n')[0];
  } finally {
    await context.close().catch(() => {});
  }
  return out;
}
