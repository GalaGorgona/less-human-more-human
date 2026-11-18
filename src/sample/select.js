// Builds the sample (CLAUDE.md, section 5.1). Pure: no network.
import { urlKey } from './urls.js';
import { seededShuffle, seededWeightedOrder } from './rng.js';
import { describePages, isArchiveType, typeOfUrl } from './templates.js';
import { mandatoryKind, MANDATORY_KINDS } from './mandatory.js';

const ARCHIVE_WEIGHT = 0.25;

// Reasons are codes; the terminal and the report translate them.
// Returns { pages: [{ url, reasons: [{ code, detail? }] }], skipped, languages }.
export function selectSample({ entered, home, critical = [], candidates = [], notFound = null, maxPages = 20, linkTexts = {} }) {
  const sample = new Map();
  const skipped = [];
  const missing = [];
  const add = (url, code, detail) => {
    const key = urlKey(url);
    if (!sample.has(key)) sample.set(key, { url, reasons: [] });
    const reasons = sample.get(key).reasons;
    if (!reasons.some((r) => r.code === code && r.detail === detail)) reasons.push(detail ? { code, detail } : { code });
    return sample.get(key);
  };
  const has = (url) => sample.has(urlKey(url));
  const room = () => sample.size < maxPages;

  const all = [{ url: entered }, { url: home }, ...critical.map((url) => ({ url })), ...candidates];
  const { pages: described, languages } = describePages(all.filter((e, i, a) => a.findIndex((o) => urlKey(o.url) === urlKey(e.url)) === i));
  const info = new Map(described.map((p) => [p.key, p]));
  const infoOf = (url) => info.get(urlKey(url));

  // 1-3. Always included, even above the limit.
  add(entered, 'entered');
  add(home, 'home');
  const mainLang = infoOf(entered)?.lang ?? '';
  for (const lang of languages) {
    if (lang === mainLang) continue;
    const langHome = described.find((p) => p.lang === lang && p.type === 'home');
    add(langHome ? langHome.url : new URL(`/${lang}/`, home).href, 'language-home', lang);
  }
  [...new Set(critical.map(urlKey))].forEach((key, i) => add(critical.find((u) => urlKey(u) === key), 'critical', String(i + 1)));

  // Pages that may still be picked: main language, plus pages that exist in no main-language version.
  const mainClusters = new Set(described.filter((p) => p.lang === mainLang).map((p) => p.cluster));
  const eligible = described.filter((p) => !has(p.url) && p.type !== 'home' && (p.lang === mainLang || !mainClusters.has(p.cluster)));

  // 4. One page per template type.
  const types = [...new Set(eligible.map((p) => p.type))].sort();
  for (const type of types) {
    const already = [...sample.values()].find((s) => infoOf(s.url)?.type === type);
    if (already) { add(already.url, 'template', type); continue; }
    const pool = seededShuffle(eligible.filter((p) => p.type === type).map((p) => p.url));
    if (!room()) { skipped.push({ url: pool[0], code: 'max-pages' }); continue; }
    add(pool[0], 'template', type);
  }

  // 5. Mandatory pages, if they exist (shortest path first, then alphabetical).
  for (const kind of MANDATORY_KINDS) {
    const matches = described
      .filter((p) => p.type !== 'home' && (p.lang === mainLang || !mainClusters.has(p.cluster)))
      .filter((p) => mandatoryKind(new URL(p.url).pathname) === kind || mandatoryKind(linkTexts[p.url] ?? '') === kind)
      .sort((a, b) => a.rest.length - b.rest.length || a.url.localeCompare(b.url));
    if (!matches.length) { missing.push(kind); continue; }
    const present = [...sample.values()].find((s) => matches.some((m) => urlKey(m.url) === urlKey(s.url)));
    if (present) { add(present.url, 'mandatory', kind); continue; }
    if (!room()) { skipped.push({ url: matches[0].url, code: 'max-pages', mandatory: kind }); continue; }
    add(matches[0].url, 'mandatory', kind);
  }
  if (notFound) {
    if (room() || has(notFound)) add(notFound, 'not-found');
    else skipped.push({ url: notFound, code: 'max-pages', mandatory: 'not-found' });
  }

  // 5b. Up to 3 pages per page type, so shared templates can be detected (CLAUDE.md, 6.3).
  // The extra pages are at most half of --max-pages. Archives and standalone pages stay at one.
  const inMain = (p) => p.type !== 'home' && (p.lang === mainLang || !mainClusters.has(p.cluster));
  const extraLimit = Math.floor(maxPages / 2);
  const pools = new Map();
  for (const type of types.filter((ty) => ty !== 'single' && !isArchiveType(ty))) {
    pools.set(type, seededShuffle(described.filter((p) => p.type === type && !has(p.url) && inMain(p)).map((p) => p.url)));
  }
  const inSample = (type) => [...sample.values()].filter((x) => (infoOf(x.url)?.type ?? typeOfUrl(x.url, languages)) === type).length;
  let extras = 0;
  for (let progressed = true; progressed && room() && extras < extraLimit;) {
    progressed = false;
    for (const [type, pool] of pools) {
      if (!room() || extras >= extraLimit) break;
      if (inSample(type) >= 3 || !pool.length || inSample(type) + pool.length < 3) continue;
      add(pool.shift(), 'template-extra', type);
      extras++;
      progressed = true;
    }
  }

  // 6. The rest at random, with a fixed seed.
  // Tag and category archives weigh less than content pages.
  const rest = seededWeightedOrder(
    described
      .filter((p) => !has(p.url) && p.type !== 'home' && (p.lang === mainLang || !mainClusters.has(p.cluster)))
      .map((p) => ({ value: p.url, weight: isArchiveType(p.type) ? ARCHIVE_WEIGHT : 1 })),
  );
  for (const url of rest) {
    if (!room()) break;
    add(url, 'random');
  }

  // Every page keeps its type (used to detect shared templates between pages of one type).
  const typed = [...sample.values()].map((p) => ({
    ...p,
    type: notFound && urlKey(p.url) === urlKey(notFound) ? 'not-found' : infoOf(p.url)?.type ?? typeOfUrl(p.url, languages),
  }));
  return { pages: typed, skipped, missing, languages: [...languages], candidates: described };
}
