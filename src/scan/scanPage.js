import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { createRequire } from 'node:module';
import { AXE_TAGS } from './axeConfig.js';
import { VIEWPORTS, mobileUserAgent } from './viewports.js';

const require = createRequire(import.meta.url);
const NAV_TIMEOUT_MS = 30_000;
const IDLE_TIMEOUT_MS = 10_000;

// Scans one URL in one viewport. Never throws: failures are recorded in `error`.
async function scanInViewport(browser, url, name) {
  const options = { ...VIEWPORTS[name] };
  if (options.isMobile) options.userAgent = mobileUserAgent(browser.version());
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const result = { viewport: name, size: VIEWPORTS[name].viewport, status: null, finalUrl: null, error: null };
  try {
    const response = await page.goto(url, { waitUntil: 'load', timeout: NAV_TIMEOUT_MS });
    result.status = response ? response.status() : null;
    result.finalUrl = page.url();
    // Best effort: late requests should not make the scan fail.
    await page.waitForLoadState('networkidle', { timeout: IDLE_TIMEOUT_MS }).catch(() => {});
    if (result.status !== null && result.status >= 400) {
      result.error = { code: 'http', status: result.status };
      return result;
    }
    const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    result.title = await page.title();
    result.violations = axe.violations;
    result.incomplete = axe.incomplete;
    result.passes = axe.passes;
    result.inapplicable = axe.inapplicable;
    result.axeVersion = axe.testEngine?.version ?? null;
  } catch (err) {
    result.error = { code: 'failed', detail: err.message.split('\n')[0] };
  } finally {
    await context.close();
  }
  return result;
}

export async function scanPageRaw(url, viewportList) {
  const browser = await chromium.launch();
  try {
    const results = [];
    for (const name of viewportList) results.push(await scanInViewport(browser, url, name));
    return {
      tool: 'less-human-more-human',
      mode: 'page',
      url,
      scannedAt: new Date().toISOString(),
      axeTags: AXE_TAGS,
      axeVersion: require('axe-core/package.json').version,
      browser: `Chromium ${browser.version()}`,
      results,
    };
  } finally {
    await browser.close();
  }
}
