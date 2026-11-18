import AxeBuilder from '@axe-core/playwright';
import { createRequire } from 'node:module';
import { AXE_TAGS } from './axeConfig.js';
import { VIEWPORTS, mobileUserAgent } from './viewports.js';
import { probeComponents } from './components.js';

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
export async function scanInViewport(browser, url, name, { allowErrorStatus = false, shouldAnalyse = () => true } = {}) {
  const options = { ...VIEWPORTS[name] };
  if (options.isMobile) options.userAgent = mobileUserAgent(browser.version());
  const context = await browser.newContext(options);
  const result = { viewport: name, size: VIEWPORTS[name].viewport, status: null, finalUrl: null, error: null };
  try {
    await withTimeout((async () => {
      const page = await context.newPage();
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
      const probe = await page.evaluate(probeComponents).catch(() => ({}));
      const { menuOutsideNav, ...components } = probe;
      result.components = components;
      if (menuOutsideNav) axe.violations.push(menuOutsideNavViolation(menuOutsideNav));
      result.title = await page.title();
      result.violations = axe.violations;
      result.incomplete = axe.incomplete;
      result.passes = axe.passes;
      result.inapplicable = axe.inapplicable;
      result.axeVersion = axe.testEngine?.version ?? null;
    })(), PAGE_TIMEOUT_MS);
  } catch (err) {
    result.error = { code: 'failed', detail: err.message.split('\n')[0] };
  } finally {
    await context.close().catch(() => {});
  }
  return result;
}
