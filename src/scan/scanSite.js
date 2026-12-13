// Runs a whole scan: finds the pages, picks the sample and analyses it (CLAUDE.md, sections 4.1 and 5).
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { AXE_TAGS } from './axeConfig.js';
import { AXE_VERSION, scanInViewport } from './scanPage.js';
import { discoverSitemap, fetchRobots, cleanEntries, cleanLinks, harvestMenuLinks, isAllowedByRobots } from './discover.js';
import { normalizeUrl, sameSite, urlKey } from '../sample/urls.js';
import { selectSample } from '../sample/select.js';
import { describePages, isFlatSite, typeOfUrl } from '../sample/templates.js';
import { SAMPLE_SEED } from '../sample/rng.js';
import { findStatement } from './external.js';
import { runAssists } from '../assist/index.js';
import { createShots } from '../assist/shots.js';

export const CONCURRENCY = 2; // few pages at a time: be kind to the site
const SECONDS_PER_PAGE_VIEWPORT = 7;
export const MANY_URLS = 50;
const NOT_FOUND_PATH = '/lhmh-no-existe-4f2a9c';

// Time of the assisted checks (Tab walk, 320 px, lists): about 3 s per page for the 320 px check and 8 s (4 in quick mode)
// per page of the walk, which only covers a few pages.
export function assistSeconds(pages, depth) {
  const quick = depth === 'quick';
  const reflow = quick ? Math.min(pages, 3) : pages;
  const walk = quick ? Math.min(pages, 3) : Math.min(pages, 8);
  const zoom = quick ? Math.min(pages, 3) : Math.min(pages, 3);
  return (reflow * 3 + walk * (quick ? 4 : 8) + zoom * 5) / CONCURRENCY + 5;
}

// depth: 'full' or 'quick' to add the assisted checks to the estimate; leave it out for the page analysis alone.
export function estimateSeconds(pages, viewports, depth = null) {
  return (pages * viewports * SECONDS_PER_PAGE_VIEWPORT) / CONCURRENCY + (depth ? assistSeconds(pages, depth) : 0);
}

export function estimateMinutes(pages, viewports, depth = null) {
  return Math.max(1, Math.ceil(estimateSeconds(pages, viewports, depth) / 60));
}

// Time left, from how long the pages done so far really took. Null until there is enough to go on.
export function remainingSeconds(elapsedSeconds, done, total) {
  if (done < CONCURRENCY || done >= total) return null;
  return (elapsedSeconds / done) * (total - done);
}

// Reads a file with one URL per line (blank lines and # comments are ignored).
export async function readUrlsFile(file) {
  const text = await readFile(file, 'utf8');
  return text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
}

// Builds the list of pages to analyse, without analysing anything yet.
export async function planScan({ browser, url, mode, maxPages, critical = [], sitemapUrl, urlsList = [], respectRobots = false }) {
  const entered = normalizeUrl(url);
  const scheme = new URL(entered).protocol;
  const origin = new URL(entered).origin;
  const home = normalizeUrl(origin + '/');
  const warnings = [];
  const sample = {
    mode, sitemapFound: false, sitemaps: [], robots: respectRobots ? 'respected' : 'ignored',
    seed: SAMPLE_SEED, maxPages, languages: [], pages: [], process: [], skipped: [], documents: [], warnings, candidates: 0,
  };

  if (mode === 'page') {
    sample.pages = [{ url: entered, reasons: [{ code: 'entered' }], type: typeOfUrl(entered) }];
    return sample;
  }

  if (mode === 'urls') {
    const documents = [];
    const pages = new Map();
    const add = (u, code) => {
      const key = urlKey(u);
      if (!pages.has(key)) pages.set(key, { url: u, reasons: [] });
      pages.get(key).reasons.push({ code });
    };
    add(entered, 'entered');
    const cleaned = cleanEntries(urlsList.map((loc) => ({ loc, alternates: [] })), { site: entered, foundOn: 'urls-file' });
    documents.push(...cleaned.documents);
    for (const c of cleaned.candidates) add(c.url, 'urls-file');
    const { languages } = describePages([...pages.values()].map((p) => ({ url: p.url })));
    sample.pages = [...pages.values()].map((p) => ({ ...p, type: typeOfUrl(p.url, languages) }));
    sample.documents = documents;
    sample.candidates = cleaned.candidates.length;
    return sample;
  }

  // Default mode: the website, from its sitemap or, without one, from its menu and footer.
  const discovered = await discoverSitemap(origin, { sitemapUrl });
  let disallow = discovered.disallow;
  if (respectRobots && sitemapUrl) disallow = (await fetchRobots(origin)).disallow;
  warnings.push(...discovered.warnings);
  let cleaned;
  let linkTexts = {};
  if (discovered.found) {
    sample.sitemapFound = true;
    sample.sitemaps = discovered.sources;
    cleaned = cleanEntries(discovered.entries, { site: entered, foundOn: discovered.sources[0] ?? 'sitemap' });
  } else {
    warnings.push({ code: 'no-sitemap' });
    try {
      const { links, allLinks, finalUrl } = await harvestMenuLinks(browser, entered);
      cleaned = cleanLinks(links, { site: entered, foundOn: finalUrl });
      if (!cleaned.candidates.length) {
        // No usable links in header, nav or footer: use the same-site links of the whole page, with the same limit.
        warnings.push({ code: 'no-menu-links' });
        cleaned = cleanLinks(allLinks, { site: entered, foundOn: finalUrl });
      }
      linkTexts = cleaned.linkTexts;
    } catch (err) {
      warnings.push({ code: 'links-failed', detail: err.message.split('\n')[0] });
      cleaned = { candidates: [], documents: [], outside: 0 };
    }
  }
  sample.documents = cleaned.documents;

  let candidates = cleaned.candidates;
  if (respectRobots) {
    const blocked = candidates.filter((c) => !isAllowedByRobots(new URL(c.url).pathname + new URL(c.url).search, disallow));
    candidates = candidates.filter((c) => !blocked.includes(c));
    sample.skipped.push(...blocked.map((b) => ({ url: b.url, code: 'robots' })));
  }
  sample.candidates = candidates.length;

  const criticalUrls = critical.map((c) => normalizeUrl(c, { base: origin, scheme })).filter((c) => c && sameSite(c, entered));
  const chosen = selectSample({
    entered, home, critical: criticalUrls, candidates, notFound: normalizeUrl(origin + NOT_FOUND_PATH), maxPages, linkTexts,
  });
  sample.pages = chosen.pages;
  // The critical path pages, in the order given, as one process (CLAUDE.md, section 5.2).
  sample.process = chosen.pages
    .map((p) => ({ url: p.url, step: Number(p.reasons.find((r) => r.code === 'critical')?.detail) }))
    .filter((p) => p.step)
    .sort((a, b) => a.step - b.step);
  sample.skipped.push(...chosen.skipped);
  sample.languages = chosen.languages;

  // Mandatory pages that exist but did not fit in --max-pages: say so, they are not "missing".
  const leftOut = chosen.skipped.filter((x) => x.mandatory).map((x) => x.mandatory);
  if (leftOut.length) warnings.push({ code: 'mandatory-limit', detail: leftOut });
  for (const kind of chosen.missing) warnings.push({ code: 'mandatory-missing', detail: kind });
  if (isFlatSite(chosen.candidates)) warnings.push({ code: 'flat-urls' });
  if (chosen.languages.length && !candidates.some((c) => c.alternates.length)) {
    warnings.push({ code: 'languages-no-hreflang', detail: chosen.languages.join(', ') });
  }
  return sample;
}

// Analyses the pages of a plan, a few at a time. A failing page is recorded and the rest go on.
export async function analysePages({ browser, sample, viewports, onPageDone = () => {}, shots = null }) {
  const claims = new Map(sample.pages.map((p, i) => [urlKey(p.url), i]));
  const stepOf = (p) => Number(p.reasons.find((r) => r.code === 'critical')?.detail) || undefined;
  const pages = sample.pages.map((p) => ({ url: p.url, type: p.type, reasons: p.reasons, ...(stepOf(p) && { processStep: stepOf(p) }), results: [] }));
  let next = 0;
  let done = 0;
  const started = Date.now();

  const worker = async () => {
    while (next < pages.length) {
      const index = next++;
      const page = pages[index];
      const allowErrorStatus = page.reasons.some((r) => r.code === 'not-found');
      const shouldAnalyse = (finalUrl) => {
        const key = urlKey(finalUrl);
        if (!claims.has(key)) claims.set(key, index);
        return claims.get(key) === index;
      };
      for (const viewport of viewports) {
        const result = await scanInViewport(browser, page.url, viewport, { allowErrorStatus, shouldAnalyse, extractLists: viewport === viewports[0], shots });
        if (result.skipped) { page.skipped = result.skipped; break; }
        page.results.push(result);
      }
      done++;
      onPageDone(done, pages.length, page, { remainingSeconds: remainingSeconds((Date.now() - started) / 1000, done, pages.length) });
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, pages.length) }, worker));

  // A made-up URL that answers 200 means the site does not report missing pages.
  const notFound = pages.find((p) => p.reasons.some((r) => r.code === 'not-found'));
  if (notFound?.results.some((r) => r.status === 200)) sample.warnings.push({ code: 'not-found-soft' });
  for (const p of pages) {
    if (p.skipped) sample.skipped.push({ url: p.url, code: p.skipped.code, detail: p.skipped.target });
  }
  return pages;
}

// Chromium is not part of the npm package: on a clean machine it has to be downloaded once.
async function launchBrowser() {
  try {
    return await chromium.launch();
  } catch (err) {
    if (/Executable doesn't exist/i.test(String(err?.message))) {
      throw Object.assign(new Error('Chromium is not installed'), {
        code: 'LHMH_NO_BROWSER',
        playwrightVersion: createRequire(import.meta.url)('playwright/package.json').version,
      });
    }
    throw err;
  }
}

// Whole scan. `onPlan(sample)` runs before any page is analysed, `onPageDone` after each one.
export async function scanSite({ url, viewports, depth = 'full', outDir = null, onPlan = () => {}, onPageDone, onAssistPhase, ...options }) {
  const browser = await launchBrowser();
  try {
    const sample = await planScan({ browser, url, ...options });
    onPlan(sample);
    const startedAt = Date.now();
    const shots = createShots({ dir: outDir });
    const pages = await analysePages({ browser, sample, viewports, onPageDone, shots });
    const statement = await findStatement({ pages, sample });
    const assist = await runAssists({ browser, pages, sample, depth, shots, onPhase: onAssistPhase });
    const timing = {
      estimatedSeconds: Math.round(estimateSeconds(sample.pages.length, viewports.length, depth)),
      actualSeconds: Math.round((Date.now() - startedAt) / 1000),
    };
    return {
      tool: 'less-human-more-human',
      mode: sample.mode,
      url,
      scannedAt: new Date().toISOString(),
      axeTags: AXE_TAGS,
      axeVersion: AXE_VERSION,
      browser: `Chromium ${browser.version()}`,
      viewports,
      depth,
      timing,
      sample: { ...sample, pages: sample.pages },
      pages,
      assist,
      statement,
    };
  } finally {
    await browser.close();
  }
}
