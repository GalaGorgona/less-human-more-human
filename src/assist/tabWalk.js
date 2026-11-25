// Assisted checks of the keyboard (CLAUDE.md, 8.3): skip link, walk with Tab, keyboard traps, invisible focus, focus hidden
// behind fixed content (2.4.11) and change of context on focus (3.2.1). The tool gathers evidence and points at signs;
// it never marks anything as passing.
import { diffPng, slug } from './shots.js';

export const MAX_PRESSES_FULL = 200;
export const MAX_PRESSES_QUICK = 100;
const VIEWPORT = { width: 1366, height: 768 };
const CLIP_MARGIN = 16;
const MIN_CHANGED_PIXELS = 8;
const MIN_CHANGED_RATIO = 0.004; // of the area around the element
const TRAP_REPEATS = 3;
const MAX_PERIOD = 12;
const IFRAME_RUN = 25;

export const SKIP_TEXT = 'skip|saltar|salta|ir al (contenido|principal)|vés al contingut|salta al contingut|vai al contenuto|salta al contenuto|passa al contenuto|go to (main|content)|main content|contenido principal';

// ---- Skip link -------------------------------------------------------------------------------------------------

// Runs inside the page, with the first focused element.
function inspectFirstFocus(skipText) {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return { focused: false };
  const text = ((el.getAttribute('aria-label') || el.textContent || '').trim()).slice(0, 80);
  const a = el.tagName === 'A' ? el : null;
  const sameDoc = !!a && a.origin === location.origin && a.pathname === location.pathname && !!a.hash;
  const id = sameDoc ? decodeURIComponent(a.hash.slice(1)) : '';
  const target = id ? (document.getElementById(id) || document.getElementsByName(id)[0] || null) : null;
  const r = el.getBoundingClientRect();
  const s = getComputedStyle(el);
  const visible = r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && s.visibility !== 'hidden' && parseFloat(s.opacity) > 0 && s.clip !== 'rect(0px, 0px, 0px, 0px)';
  window.__lhmhSkipTarget = target;
  return {
    focused: true, tag: el.tagName.toLowerCase(), text, href: a ? a.getAttribute('href') : null,
    isSkipText: new RegExp(skipText, 'i').test(`${text} ${id}`) || /^(main|content|contenido|contingut|contenuto|primary|maincontent|main-content)$/i.test(id),
    sameDoc, targetId: id, targetExists: !!target, visible, landmarks: !!document.querySelector('main, [role="main"]'),
  };
}

// After pressing Enter on the skip link and then Tab: the focus must be in the target or after it.
function inspectAfterSkip() {
  const target = window.__lhmhSkipTarget;
  const active = document.activeElement;
  if (!target || !active) return { moved: false };
  const inside = target === active || target.contains(active);
  const after = !!(target.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING);
  return { moved: inside || after };
}

// status: 'ok' | 'none' | 'not-first' | 'target-missing' | 'not-working' | 'not-visible' | 'unable'
export async function checkSkipLink(page, { firstSeen = [] } = {}) {
  await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
  await page.keyboard.press('Tab');
  const first = await page.evaluate(inspectFirstFocus, SKIP_TEXT);
  if (!first.focused) return { status: 'none', first: null, landmarks: first.landmarks ?? false };
  const summary = { first: { tag: first.tag, text: first.text, href: first.href }, landmarks: first.landmarks };
  if (!(first.tag === 'a' && first.sameDoc && first.isSkipText)) {
    // Is there a skip link a bit later (after a cookie banner, for example)?
    return { status: 'none', ...summary };
  }
  if (!first.targetExists) return { status: 'target-missing', ...summary, targetId: first.targetId };
  if (!first.visible) return { status: 'not-visible', ...summary, targetId: first.targetId };
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  const after = await page.evaluate(inspectAfterSkip);
  return { status: after.moved ? 'ok' : 'not-working', ...summary, targetId: first.targetId };
}

// ---- Walk with Tab ---------------------------------------------------------------------------------------------

const STYLE_PROPS = ['outlineStyle', 'outlineWidth', 'outlineColor', 'outlineOffset', 'boxShadow', 'borderTopColor', 'borderTopWidth', 'borderBottomColor',
  'backgroundColor', 'color', 'textDecorationLine', 'textDecorationColor', 'opacity', 'filter', 'transform'];

// Runs inside the page, right after a Tab press: describes the focused element.
function readFocus(styleProps) {
  window.__lhmh ??= { n: 0, ids: new WeakMap(), last: null };
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return { body: true, url: location.href };
  const state = window.__lhmh;
  if (!state.ids.has(el)) state.ids.set(el, ++state.n);
  state.last = el;
  const cssPath = (node) => {
    const parts = [];
    for (let e = node, i = 0; e && e !== document.body && i < 3; e = e.parentElement, i++) {
      const cls = [...e.classList].filter((c) => !/\d{3,}/.test(c)).slice(0, 2).map((c) => `.${CSS.escape(c)}`).join('');
      parts.unshift(e.id && !/\d{3,}/.test(e.id) ? `${e.tagName.toLowerCase()}#${CSS.escape(e.id)}` : e.tagName.toLowerCase() + cls);
    }
    return parts.join(' > ');
  };
  // Style signature. With no outline, its colour and offset do not matter (the browser changes the offset on focus).
  state.sig ??= (node) => {
    const s = getComputedStyle(node);
    const noOutline = s.outlineStyle === 'none' || s.outlineWidth === '0px';
    return styleProps.filter((p) => !(noOutline && p.startsWith('outline') && p !== 'outlineStyle')).map((p) => s[p]).join('|');
  };
  const sig = state.sig;
  const r = el.getBoundingClientRect();
  // Is the focused element covered? Nine points, only those inside the window.
  let inView = 0;
  let covered = 0;
  let by = null;
  // Only fixed or sticky content counts (2.4.11), and an element with no size cannot be covered.
  const isPinned = (node) => {
    for (let n = node; n && n !== document.documentElement; n = n.parentElement) {
      const pos = getComputedStyle(n).position;
      if (pos === 'fixed' || pos === 'sticky') return true;
    }
    return false;
  };
  for (const fx of r.width < 2 || r.height < 2 ? [] : [0.15, 0.5, 0.85]) {
    for (const fy of [0.15, 0.5, 0.85]) {
      const x = r.left + r.width * fx;
      const y = r.top + r.height * fy;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      inView++;
      const top = document.elementsFromPoint(x, y)[0];
      if (top && top !== el && !el.contains(top) && !top.contains(el) && isPinned(top)) {
        covered++;
        by ??= cssPath(top);
      }
    }
  }
  return {
    body: false, id: state.ids.get(el), tag: el.tagName.toLowerCase(), selector: cssPath(el),
    text: ((el.getAttribute('aria-label') || el.textContent || el.getAttribute('alt') || el.value || el.getAttribute('title') || '').trim()).slice(0, 60),
    rect: { x: r.left, y: r.top, w: r.width, h: r.height }, url: location.href,
    inModal: !!el.closest('dialog[open], [aria-modal="true"], [role="dialog"]'), isIframe: el.tagName === 'IFRAME',
    focusVisible: el.matches(':focus-visible'), sig: sig(el), cover: { inView, covered, by },
  };
}

const countFocusables = () => document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]').length;

// A keyboard trap: the focus goes round and round a small group, without going through the first element, at least
// TRAP_REPEATS laps. A cycle of one element lasting IFRAME_RUN presses is the focus held by an iframe.
// Pure function: ids is the sequence of ids of the focused elements, inModal tells which ids are in a modal dialog.
export function detectTrap(ids, { firstId, inModal = new Set() }) {
  const tail = ids.slice(-60);
  for (let period = 1; period <= MAX_PERIOD; period++) {
    const need = period === 1 ? IFRAME_RUN : period * TRAP_REPEATS;
    if (tail.length < need) continue;
    const recent = tail.slice(-need);
    if (!recent.every((id, i) => id === recent[i % period])) continue;
    const members = [...new Set(recent.slice(0, period))];
    if (members.includes(firstId)) continue;
    if (members.every((m) => inModal.has(m))) return { kind: 'modal', period, members };
    return { kind: period === 1 ? 'iframe' : 'trap', period, members };
  }
  return null;
}

const expand = (rect, margin, vw, vh) => {
  const x = Math.max(0, Math.floor(rect.x - margin));
  const y = Math.max(0, Math.floor(rect.y - margin));
  const right = Math.min(vw, Math.ceil(rect.x + rect.w + margin));
  const bottom = Math.min(vh, Math.ceil(rect.y + rect.h + margin));
  return { x, y, width: right - x, height: bottom - y };
};

// Decides whether the focused element changes visually. `focused` and `blurred` are PNG clips of the same area, `blurredAgain`
// a second capture without focus to measure noise (video, animations). Pure: the numbers come from diffPng.
export function classifyFocus({ diff, noise, styleChanged, area, focusVisible }) {
  if (!focusVisible) return { status: 'inconclusive', reason: 'not-focus-visible' };
  if (!diff) return { status: 'inconclusive', reason: 'size' };
  const threshold = Math.max(MIN_CHANGED_PIXELS, Math.round(area * MIN_CHANGED_RATIO));
  if (diff.changed >= threshold) return { status: 'visible', changed: diff.changed };
  if (noise && noise.changed > Math.max(2, threshold / 4)) return { status: 'inconclusive', reason: 'noise', changed: diff.changed };
  return { status: styleChanged ? 'weak' : 'invisible', changed: diff.changed };
}

// Walks a page with Tab. Returns the sequence and what was found.
// { url, status: 'done'|'unable', presses, returned, limit, sequence, trap, invisible[], offscreen[], weak[], inconclusive, covered[], contextChange, skip, reached, totalFocusables }
// offscreen: the focus lands on something that is entirely outside the window (nothing to see, so it is not tested for a visible focus).
export async function walkPage(browser, url, { maxPresses = MAX_PRESSES_FULL, shots, withSkipLink = true } = {}) {
  const result = { url, status: 'unable', presses: 0, returned: false, limit: false, sequence: [], trap: null, invisible: [], offscreen: [], weak: [], inconclusive: 0, tested: 0, covered: [], contextChange: null, skip: null };
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const opened = []; // windows opened by the page itself (popups)
  try {
    const load = async (page) => {
      await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(300);
    };
    if (withSkipLink) {
      const first = await context.newPage();
      await load(first);
      result.skip = await checkSkipLink(first).catch((err) => ({ status: 'unable', reason: err.message.split('\n')[0] }));
      await first.close();
    }
    const page = await context.newPage();
    page.on('popup', (p) => opened.push(p));
    await load(page);
    const helper = await context.newPage();
    await helper.goto('about:blank');
    const total = await page.evaluate(countFocusables);
    const slugged = slug(url);

    const seen = new Set();
    const ids = [];
    const inModal = new Set();
    let firstId = null;
    let lastUrl = page.url();
    let previous = null;
    await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });

    for (let press = 1; press <= maxPresses; press++) {
      let info;
      try {
        await page.keyboard.press('Tab');
        info = await page.evaluate(readFocus, STYLE_PROPS);
      } catch {
        // The page navigated while the focus moved: change of context.
        await page.waitForURL((u) => u.href !== lastUrl, { timeout: 5000 }).catch(() => {});
        result.contextChange = { after: previous?.selector ?? null, from: lastUrl, to: page.url(), newWindow: false };
        result.presses = press;
        break;
      }
      result.presses = press;
      if (opened.length > 0 && !result.contextChange) result.contextChange = { after: previous?.selector ?? null, from: lastUrl, to: opened[0].url(), newWindow: true };
      if (info.url !== lastUrl && !result.contextChange) result.contextChange = { after: previous?.selector ?? null, from: lastUrl, to: info.url, newWindow: false };
      if (result.contextChange) break;
      if (info.body) { result.returned = press > 1; break; }
      if (press === 1) firstId = info.id;
      else if (info.id === firstId) { result.returned = true; break; }
      ids.push(info.id);
      if (info.inModal) inModal.add(info.id);
      result.sequence.push({ n: press, id: info.id, tag: info.tag, selector: info.selector, text: info.text });
      previous = info;

      // Hidden behind fixed content (2.4.11): all the visible sample points are covered.
      if (info.cover.inView > 0 && info.cover.covered === info.cover.inView && !seen.has(info.id)) {
        const buffer = await page.screenshot({ type: 'jpeg', quality: 55 }).catch(() => null);
        result.covered.push({ n: press, selector: info.selector, text: info.text, by: info.cover.by, screenshot: buffer ? await shots?.save(`tab-covered-${slugged}-${press}.jpg`, buffer) ?? null : null });
      }

      // Outside the window: the focus is lost, which is a different problem from an indicator that does not show.
      const out = info.rect.w >= 2 && info.rect.h >= 2 && (info.rect.x >= VIEWPORT.width || info.rect.x + info.rect.w <= 0 || info.rect.y >= VIEWPORT.height || info.rect.y + info.rect.h <= 0);
      if (out && !seen.has(info.id)) {
        seen.add(info.id);
        result.offscreen.push({ n: press, selector: info.selector, text: info.text, tag: info.tag, rect: { x: Math.round(info.rect.x), y: Math.round(info.rect.y), w: Math.round(info.rect.w), h: Math.round(info.rect.h) } });
      }

      // Visible focus: compare the area with and without focus.
      if (!seen.has(info.id) && !info.isIframe && info.rect.w >= 2 && info.rect.h >= 2) {
        seen.add(info.id);
        result.tested++;
        const clip = expand(info.rect, CLIP_MARGIN, VIEWPORT.width, VIEWPORT.height);
        if (clip.width >= 4 && clip.height >= 4) {
          const opts = { clip, type: 'png', animations: 'disabled', caret: 'hide' };
          try {
            const focusedShot = await page.screenshot(opts);
            await page.evaluate(() => window.__lhmh.last.blur());
            const sigBlurred = await page.evaluate(() => window.__lhmh.sig(window.__lhmh.last));
            const blurredShot = await page.screenshot(opts);
            const diff = await diffPng(helper, focusedShot, blurredShot);
            let noise = null;
            if (diff && diff.changed < Math.max(MIN_CHANGED_PIXELS, Math.round(clip.width * clip.height * MIN_CHANGED_RATIO))) {
              noise = await diffPng(helper, blurredShot, await page.screenshot(opts));
            }
            await page.evaluate(() => window.__lhmh.last.focus({ preventScroll: true }));
            const verdict = classifyFocus({ diff, noise, styleChanged: sigBlurred !== info.sig, area: clip.width * clip.height, focusVisible: info.focusVisible });
            const entry = { n: press, selector: info.selector, text: info.text, tag: info.tag, changedPixels: verdict.changed ?? null };
            if (verdict.status === 'invisible') {
              entry.screenshots = {
                withFocus: await shots?.save(`tab-focus-${slugged}-${press}-with.png`, focusedShot) ?? null,
                withoutFocus: await shots?.save(`tab-focus-${slugged}-${press}-without.png`, blurredShot) ?? null,
              };
              result.invisible.push(entry);
            } else if (verdict.status === 'weak') result.weak.push(entry);
            else if (verdict.status === 'inconclusive') result.inconclusive++;
          } catch {
            result.inconclusive++;
            await page.evaluate(() => window.__lhmh?.last?.focus?.({ preventScroll: true })).catch(() => {});
          }
        }
      }
      lastUrl = info.url;
      if (ids.length >= 9 && detectTrap(ids, { firstId, inModal })) break; // no need to keep pressing: it goes round and round
    }
    result.limit = !result.returned && !result.contextChange && result.presses >= maxPresses;
    result.trap = detectTrap(ids, { firstId, inModal });
    result.totalFocusables = total;
    result.reached = new Set(ids).size; // distinct elements the Tab key reached
    result.status = 'done';
  } catch (err) {
    result.reason = err.message.split('\n')[0];
  } finally {
    await context.close().catch(() => {});
  }
  return result;
}
