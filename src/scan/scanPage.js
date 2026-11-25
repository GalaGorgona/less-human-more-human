import { probeConsistency } from './consistency.js';
import AxeBuilder from '@axe-core/playwright';
import { createRequire } from 'node:module';
import { AXE_TAGS } from './axeConfig.js';
import { VIEWPORTS, mobileUserAgent } from './viewports.js';
import { probeComponents, COOKIE_PATTERNS } from './components.js';
import { collectRequests, probeImages, summariseRequests } from './weight.js';
import { probeExternal, externalPatterns } from './external.js';
import { probeLists, analyseLists, addThumbnails, LIST_LIMITS } from '../assist/lists.js';

const require = createRequire(import.meta.url);
export const AXE_VERSION = require('axe-core/package.json').version;
const NAV_TIMEOUT_MS = 30_000;
const IDLE_TIMEOUT_MS = 10_000;
const PAGE_TIMEOUT_MS = 90_000; // everything for one page in one viewport

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(`Timed out after ${ms / 1000} s`)), ms).unref())]);

const MAX_FLAGGED_NODES = 2000;

// Marks each failing element that is in a form or in the main navigation, for the impact rules (CLAUDE.md, 6.1).
async function addDomFlags(page, violations) {
  const jobs = [];
  for (const v of violations) {
    for (const node of v.nodes) {
      if (jobs.length >= MAX_FLAGGED_NODES) break;
      if (node.target.length === 1 && typeof node.target[0] === 'string') jobs.push({ node, selector: node.target[0] });
    }
  }
  if (!jobs.length) return;
  const flags = await page.evaluate((selectors) => selectors.map((sel) => {
    try {
      const el = document.querySelector(sel);
      if (!el) return null;
      return {
        inForm: !!el.closest('form') || el.matches('input, select, textarea, label, fieldset, legend, output'),
        inNav: !!el.closest('nav, [role="navigation"], header') && !el.closest('footer'),
      };
    } catch {
      return null;
    }
  }), jobs.map((j) => j.selector));
  jobs.forEach((j, i) => { if (flags[i]) j.node.lhmh = flags[i]; });
}

const MAX_TABS = 60;
const BANNER_WAIT_MS = 2000;

// Tests the cookie banner (marked by the probe) with the keyboard: is it reachable, is it the first thing in the tab order,
// and can it be closed by accepting or rejecting with Enter. closableWithKeyboard is null when the page changed while testing.
export async function checkBannerKeyboard(page) {
  const out = { reachableWithKeyboard: false, firstInTabOrder: false, closableWithKeyboard: false };
  try {
    await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
    const inside = () => page.evaluate(() => !!document.activeElement?.closest('[data-lhmh-cookie]'));
    for (let i = 1; i <= MAX_TABS && !out.reachableWithKeyboard; i++) {
      await page.keyboard.press('Tab');
      if (await inside()) Object.assign(out, { reachableWithKeyboard: true, firstInTabOrder: i === 1, tabsToReach: i });
    }
    if (!out.reachableWithKeyboard) return out;
    const kindOfFocused = () => page.evaluate((p) => {
      const el = document.activeElement;
      if (!el?.closest('[data-lhmh-cookie]')) return 'out';
      const label = ((el.tagName === 'INPUT' && el.value) || el.getAttribute('aria-label') || el.textContent || '').trim();
      return new RegExp(p.accept, 'i').test(label) || new RegExp(p.reject, 'i').test(label) ? 'close' : 'other';
    }, COOKIE_PATTERNS);
    for (let j = 0; j < 12; j++) {
      const kind = await kindOfFocused();
      if (kind === 'out') break;
      if (kind === 'close') {
        await page.keyboard.press('Enter');
        await page.waitForTimeout(700);
        const closed = await page.evaluate(() => {
          const b = document.querySelector('[data-lhmh-cookie]');
          if (!b || !b.isConnected) return true;
          const r = b.getBoundingClientRect();
          const s = getComputedStyle(b);
          return s.display === 'none' || s.visibility === 'hidden' || (r.width === 0 && r.height === 0) || parseFloat(s.opacity) === 0;
        });
        if (closed) { out.closableWithKeyboard = true; break; }
      }
      await page.keyboard.press('Tab');
    }
  } catch {
    out.closableWithKeyboard = null; // the page changed while testing: unknown
  }
  return out;
}

// Own finding (not from axe): a group of links that works as a menu but is not in a nav landmark (CLAUDE.md, 6.6).
// WCAG 1.3.1 is only "possible failure" here, and 2.4.1 too if there is no skip link and no landmark either.
export const MENU_OUTSIDE_NAV = 'lhmh-menu-outside-nav';
function menuOutsideNavViolation({ nodes, hasSkipLink, hasLandmarks }) {
  return {
    id: MENU_OUTSIDE_NAV, impact: 'moderate', tags: [], own: true, help: 'Menu links outside a navigation landmark', helpUrl: null,
    description: 'A group of links that works as a menu is not inside a nav element.',
    relatedWcag: ['1.3.1', ...(!hasSkipLink && !hasLandmarks ? ['2.4.1'] : [])],
    nodes: nodes.map((n) => ({ html: n.html, target: [n.target], impact: 'moderate' })),
  };
}

// Scans one URL in one viewport. Never throws: failures are recorded in `error`.
// allowErrorStatus: analyse the page even if it answers 404 (the made-up URL used to test the 404 page).
// shouldAnalyse(finalUrl): false when the page redirected to one that is already in the sample.
export async function scanInViewport(browser, url, name, { allowErrorStatus = false, shouldAnalyse = () => true, extractLists = false, shots = null } = {}) {
  const options = { ...VIEWPORTS[name] };
  if (options.isMobile) options.userAgent = mobileUserAgent(browser.version());
  const context = await browser.newContext(options);
  const result = { viewport: name, size: VIEWPORTS[name].viewport, status: null, finalUrl: null, error: null };
  try {
    await withTimeout((async () => {
      const page = await context.newPage();
      const requests = collectRequests(page);
      const response = await page.goto(url, { waitUntil: 'load', timeout: NAV_TIMEOUT_MS });
      result.status = response ? response.status() : null;
      result.finalUrl = page.url();
      // Best effort: late requests should not make the scan fail.
      await page.waitForLoadState('networkidle', { timeout: IDLE_TIMEOUT_MS }).catch(() => {});
      result.finalUrl = page.url();
      if (!shouldAnalyse(result.finalUrl)) { result.skipped = { code: 'redirect-duplicate', target: result.finalUrl }; return; }
      if (result.status !== null && result.status >= 400 && !allowErrorStatus) {
        result.error = { code: 'http', status: result.status };
        return;
      }
      const type = (response?.headers()['content-type'] ?? 'text/html').toLowerCase();
      if (!/html/.test(type)) { result.skipped = { code: 'not-html' }; return; }
      const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      await addDomFlags(page, axe.violations).catch(() => {});
      let probe = await page.evaluate(probeComponents, COOKIE_PATTERNS).catch(() => ({}));
      if (!probe['cookie-banner']) {
        // Many banners appear a moment after the page loads: look once more before saying there is none.
        await page.waitForTimeout(BANNER_WAIT_MS);
        probe = await page.evaluate(probeComponents, COOKIE_PATTERNS).catch(() => probe);
      }
      const { menuOutsideNav, ...components } = probe;
      result.components = components;
      if (menuOutsideNav) axe.violations.push(menuOutsideNavViolation(menuOutsideNav));
      result.title = await page.title();
      result.consistency = await page.evaluate(probeConsistency).catch(() => null);
      result.external = await page.evaluate(probeExternal, externalPatterns).catch(() => null);
      const images = await page.evaluate(probeImages, 60).catch(() => []);
      result.weight = summariseRequests(await requests.finish(), images, result.finalUrl);
      result.violations = axe.violations;
      result.incomplete = axe.incomplete;
      result.passes = axe.passes;
      result.inapplicable = axe.inapplicable;
      result.axeVersion = axe.testEngine?.version ?? null;
      if (extractLists) {
        const raw = await page.evaluate(probeLists, LIST_LIMITS).catch(() => null);
        if (raw) {
          const lists = analyseLists(raw);
          if (shots) await addThumbnails(page, lists.images, shots).catch(() => {});
          result.lists = lists;
        }
      }
      // Last, because pressing keys on the banner can change the page.
      if (components['cookie-banner']) Object.assign(components['cookie-banner'], await checkBannerKeyboard(page));
    })(), PAGE_TIMEOUT_MS);
  } catch (err) {
    result.error = { code: 'failed', detail: err.message.split('\n')[0] };
  } finally {
    await context.close().catch(() => {});
  }
  return result;
}
