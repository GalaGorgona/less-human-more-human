// Finds the URLs of a site: sitemap (with sitemap indexes) or, without one, menu and footer links.
import { XMLParser } from 'fast-xml-parser';
import { gunzipSync } from 'node:zlib';
import { normalizeUrl, sameSite, classifyUrl, urlKey } from '../sample/urls.js';

const FETCH_TIMEOUT_MS = 15_000;
const MAX_SITEMAP_BYTES = 10 * 1024 * 1024;
const MAX_INDEX_DEPTH = 3;
const MAX_URLS = 50_000;
const USER_AGENT = 'less-human-more-human (accessibility audit tool)';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  isArray: (name) => ['url', 'sitemap', 'xhtml:link'].includes(name),
});

// Downloads a text file with a time and size limit. Returns { status, text } or throws.
export async function fetchText(url, { timeoutMs = FETCH_TIMEOUT_MS, maxBytes = MAX_SITEMAP_BYTES } = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'user-agent': USER_AGENT }, redirect: 'follow' });
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > maxBytes) throw new Error('too large');
  const raw = bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes;
  return { status: res.status, text: raw.toString('utf8'), type: res.headers.get('content-type') ?? '' };
}

// Reads a sitemap or a sitemap index. Returns { kind: 'index'|'urls', sitemaps | entries }.
export function parseSitemap(xml) {
  const doc = parser.parse(xml);
  if (doc.sitemapindex) {
    return { kind: 'index', sitemaps: (doc.sitemapindex.sitemap ?? []).map((s) => String(s.loc ?? '').trim()).filter(Boolean) };
  }
  if (doc.urlset) {
    const entries = (doc.urlset.url ?? [])
      .map((u) => ({
        loc: String(u.loc ?? '').trim(),
        alternates: (u['xhtml:link'] ?? [])
          .filter((l) => String(l['@_rel']).toLowerCase() === 'alternate' && l['@_hreflang'] && l['@_href'])
          .map((l) => String(l['@_href']).trim()),
      }))
      .filter((e) => e.loc);
    return { kind: 'urls', entries };
  }
  return { kind: 'urls', entries: [] };
}

// robots.txt: sitemap lines and the Disallow rules of the "*" group.
export function parseRobots(text) {
  const sitemaps = [];
  const disallow = [];
  let applies = false;
  let inGroupHeader = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === 'sitemap' && value) sitemaps.push(value);
    else if (field === 'user-agent') {
      applies = inGroupHeader ? applies || value === '*' : value === '*';
      inGroupHeader = true;
    } else {
      inGroupHeader = false;
      if (field === 'disallow' && applies && value) disallow.push(value);
    }
  }
  return { sitemaps, disallow };
}

export function isAllowedByRobots(pathAndQuery, disallow) {
  return !disallow.some((rule) => {
    const pattern = '^' + rule.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$');
    return new RegExp(pattern).test(pathAndQuery);
  });
}

// robots.txt of a site: { sitemaps, disallow }. Empty if there is none.
export async function fetchRobots(origin) {
  try {
    const robots = await fetchText(new URL('/robots.txt', origin).href);
    if (robots.status === 200) return parseRobots(robots.text);
  } catch { /* no robots.txt */ }
  return { sitemaps: [], disallow: [] };
}

// Looks for the sitemap and follows sitemap indexes. Never throws: problems go to `warnings`.
// Returns { found, sources, entries: [{ loc, alternates }], disallow, warnings }.
export async function discoverSitemap(origin, { sitemapUrl } = {}) {
  const warnings = [];
  let disallow = [];
  let start = [];
  const explicit = new Set(); // asked for by the user or listed in robots.txt: a 404 there is worth a warning
  if (sitemapUrl) {
    start = [sitemapUrl];
    explicit.add(sitemapUrl);
  } else {
    const robots = await fetchRobots(origin);
    disallow = robots.disallow;
    start.push(...robots.sitemaps);
    robots.sitemaps.forEach((u) => explicit.add(u));
    const fallback = new URL('/sitemap.xml', origin).href;
    if (!start.includes(fallback)) start.push(fallback);
  }

  const seen = new Set();
  const sources = [];
  const entries = [];
  const visit = async (url, depth) => {
    if (seen.has(url) || entries.length >= MAX_URLS) return;
    seen.add(url);
    let parsed;
    try {
      const res = await fetchText(url);
      if (res.status !== 200) {
        if (res.status !== 404 || explicit.has(url) || depth > 0) warnings.push({ code: 'sitemap-failed', url, detail: `HTTP ${res.status}` });
        return;
      }
      parsed = parseSitemap(res.text);
    } catch (err) {
      warnings.push({ code: 'sitemap-failed', url, detail: err.message });
      return;
    }
    if (parsed.kind === 'index') {
      if (depth >= MAX_INDEX_DEPTH) { warnings.push({ code: 'sitemap-too-deep', url }); return; }
      sources.push(url);
      for (const child of parsed.sitemaps) await visit(child, depth + 1);
    } else if (parsed.entries.length) {
      sources.push(url);
      entries.push(...parsed.entries.slice(0, MAX_URLS - entries.length));
    }
  };
  for (const url of start) await visit(url, 0);
  return { found: entries.length > 0, sources, entries, disallow, warnings };
}

// Turns raw sitemap entries into clean candidates: same site, normalised, HTML only.
// Documents are returned apart. Returns { candidates, documents, outside }.
export function cleanEntries(entries, { site, foundOn }) {
  const scheme = new URL(site).protocol;
  const candidates = new Map();
  const documents = new Map();
  let outside = 0;
  for (const entry of entries) {
    const url = normalizeUrl(entry.loc, { scheme });
    if (!url) continue;
    if (!sameSite(url, site)) { outside++; continue; }
    const kind = classifyUrl(url);
    if (kind === 'document') documents.set(urlKey(url), { url, foundOn });
    else if (kind === 'page' && !candidates.has(urlKey(url))) {
      const alternates = entry.alternates.map((a) => normalizeUrl(a, { scheme })).filter(Boolean);
      candidates.set(urlKey(url), { url, alternates });
    }
  }
  return { candidates: [...candidates.values()], documents: [...documents.values()], outside };
}

const MENU_SELECTOR = 'header a[href], nav a[href], [role="navigation"] a[href], footer a[href]';

// Without a sitemap: links of one page (renders JavaScript menus). Menu and footer first; all links as a fallback.
export async function harvestMenuLinks(browser, url) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
    const read = (selector) => page.$$eval(selector, (as) => as.map((a) => ({ href: a.href, text: (a.textContent || a.getAttribute('aria-label') || '').trim().slice(0, 120) })));
    // `links`: menu and footer. `allLinks`: the whole page, for sites with no header, nav or footer links.
    return { links: await read(MENU_SELECTOR), allLinks: await read('a[href]'), finalUrl: page.url() };
  } finally {
    await context.close();
  }
}

// Same cleaning as the sitemap, for links. Returns { candidates, documents, linkTexts }.
export function cleanLinks(links, { site, foundOn }) {
  const scheme = new URL(site).protocol;
  const result = cleanEntries(links.map((l) => ({ loc: l.href, alternates: [] })), { site, foundOn });
  const linkTexts = {};
  for (const l of links) {
    const url = normalizeUrl(l.href, { scheme });
    if (url && l.text && !linkTexts[url]) linkTexts[url] = l.text;
  }
  return { ...result, linkTexts };
}
