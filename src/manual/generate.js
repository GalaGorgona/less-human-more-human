// Builds the list of manual checks for a website from what was found (CLAUDE.md, section 8).
import { CHECKS, GROUPS, SESSIONS, sessionOf } from './checks.js';
import { summariseAssist, isEssential } from '../assist/summary.js';
import { wcagFromTags } from '../analyze/normalize.js';
import { axeHelp } from '../i18n/index.js';

const MAX_EXAMPLES = 5;

// Keys where one "no" is what matters: the banner counts as reachable or closable only if it is so everywhere it was tested.
const ALL_MUST_PASS = ['reachableWithKeyboard', 'closableWithKeyboard'];

// Joins the details of one component found in several viewports or pages: lists are joined, flags are OR-ed
// (except ALL_MUST_PASS, which are AND-ed, with null meaning "unknown"), numbers keep the largest.
function mergeDetail(a = {}, b = {}) {
  const out = { ...a };
  for (const [key, value] of Object.entries(b)) {
    if (ALL_MUST_PASS.includes(key)) {
      const before = out[key];
      out[key] = !(key in out) || before === null ? value : value === null ? before : before && value;
    } else if (Array.isArray(value)) out[key] = [...new Set([...(out[key] ?? []), ...value])];
    else if (typeof value === 'boolean') out[key] = (out[key] ?? false) || value;
    else if (typeof value === 'number') out[key] = Math.max(out[key] ?? 0, value);
    else out[key] ??= value;
  }
  return out;
}

// The components found on one page, with its viewports merged: { id: detail }.
export function pageComponents(page) {
  const found = {};
  for (const r of page.results ?? []) {
    if (r.error || !r.components) continue;
    for (const [id, detail] of Object.entries(r.components)) found[id] = mergeDetail(found[id], detail);
  }
  return found;
}

const analysedPages = (data) => data.pages.filter((p) => !p.skipped && p.results.some((r) => !r.error));

// Pages for each kind of check: main (home, entered URL, critical path), keyboard (those plus one page per page type) and process.
export function pageSets(data) {
  const pages = analysedPages(data);
  const has = (p, code) => p.reasons?.some((r) => r.code === code);
  const unique = (list) => [...new Set(list.filter(Boolean))];
  const process = (data.sample?.process ?? []).map((p) => p.url).filter((u) => pages.some((p) => p.url === u));
  let main = unique([pages.find((p) => has(p, 'home'))?.url, pages.find((p) => has(p, 'entered'))?.url, ...process]);
  if (!main.length && pages.length) main = [pages[0].url];
  const keyboard = [...main];
  const covered = new Set(main.map((u) => pages.find((p) => p.url === u)?.type));
  for (const p of pages) {
    if (!p.type || p.type === 'not-found' || covered.has(p.type)) continue;
    covered.add(p.type);
    keyboard.push(p.url);
  }
  return { main, keyboard, process: process.length ? process : main };
}

// Clear title of a "review by hand" check: our own text for the common rules, axe's help text for the rest.
export const reviewTitle = (c, t) => (t.has(`manual.review.title.${c.rule}`) ? t(`manual.review.title.${c.rule}`) : (t.lang === 'es' ? c.helpEs : c.help));

// Axe results that it could not decide, one entry per rule, with the elements to review.
export function reviewChecks(data) {
  const rules = new Map();
  for (const page of analysedPages(data)) {
    for (const r of page.results) {
      if (r.error) continue;
      for (const item of r.incomplete ?? []) {
        if (!item.nodes?.length) continue;
        let rule = rules.get(item.id);
        if (!rule) rules.set(item.id, (rule = { id: item.id, help: item.help, wcag: wcagFromTags(item.tags ?? []), pages: new Set(), seen: new Set(), examples: [], count: 0 }));
        for (const node of item.nodes) {
          const selector = node.target.map((p) => (Array.isArray(p) ? p.join(' ') : p)).join(' >>> ');
          const key = `${page.url}\0${selector}`;
          if (rule.seen.has(key)) continue;
          rule.seen.add(key);
          rule.pages.add(page.url);
          rule.count++;
          if (rule.examples.length < MAX_EXAMPLES) rule.examples.push({ selector, html: node.html, page: page.url });
        }
      }
    }
  }
  return [...rules.values()]
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
    .map((r) => ({
      id: `review:${r.id}`, group: 'review', rule: r.id, help: r.help, helpEs: axeHelp(r, 'es'), wcag: r.wcag, pages: [...r.pages].sort(), occurrences: r.count,
      examples: r.examples, reason: { code: 'review' },
    }));
}

// Returns { checks, byGroup }. The checks are ordered by group; the catalogue order is kept inside each group.
export function buildManual(data) {
  const pages = analysedPages(data);
  const comps = new Map(pages.map((p) => [p.url, pageComponents(p)]));
  const where = (id) => pages.filter((p) => comps.get(p.url)[id]).map((p) => p.url);
  const detail = (id) => pages.reduce((acc, p) => (comps.get(p.url)[id] ? mergeDetail(acc, comps.get(p.url)[id]) : acc), {});
  const sets = pageSets(data);

  const multilingual = (data.sample?.languages?.length ?? 0) > 0 || where('language-switcher').length > 0;
  const hasProcess = (data.sample?.process?.length ?? 0) > 0 || where('payment').length > 0;
  const signalOf = (when) => {
    if (when === 'multilingual') return { present: multilingual, pages: [] };
    if (when === 'process') return { present: hasProcess, pages: sets.process };
    const list = where(when);
    return { present: list.length > 0, pages: list };
  };

  const checks = [];
  for (const check of CHECKS) {
    let reason = { code: 'always' };
    let group = check.group;
    let present = true;
    let urls;
    if (check.when === 'always') {
      urls = { keyboard: sets.keyboard, main: sets.main, process: sets.process, sample: [] }[check.pages];
    } else if (check.when === 'exists') {
      reason = { code: 'exists' };
      urls = [];
    } else {
      const signal = signalOf(check.when);
      if (signal.present) {
        present = true;
        urls = check.when === 'multilingual' ? [] : signal.pages;
        reason = check.when === 'multilingual' ? { code: 'multilingual' } : check.when === 'process' ? { code: 'process' } : { code: 'detected', count: signal.pages.length };
      } else if (check.fallback === 'exists') {
        present = false;
        group = 'exists';
        reason = { code: 'exists' };
        urls = [];
      } else continue;
    }
    const entry = { id: check.id, group, wcag: check.wcag, pages: urls, reason };
    if (check.when !== 'always' && check.when !== 'exists' && check.when !== 'multilingual' && check.when !== 'process' && present) {
      const d = detail(check.when);
      delete d.count;
      if (Object.keys(d).length) entry.detail = d;
    }
    checks.push(entry);
  }
  checks.push(...reviewChecks(data));

  // Assisted checks: the evidence gathered by the tool.
  const assisted = summariseAssist(data);
  for (const entry of checks) {
    const a = assisted[entry.id];
    if (!a) continue;
    entry.assist = a;
  }

  // Quick mode: only the essential checks.
  const depth = data.depth ?? 'full';
  const total = checks.length;
  const generated = checks.map((c) => ({ id: c.id, group: c.group, wcag: c.wcag, assist: c.assist }));
  if (depth === 'quick') {
    const kept = checks.filter(isEssential);
    checks.length = 0;
    checks.push(...kept);
  }
  for (const c of checks) c.session = sessionOf(c);
  checks.sort((a, b) => SESSIONS.indexOf(a.session) - SESSIONS.indexOf(b.session));

  const byGroup = Object.fromEntries(GROUPS.map((g) => [g, checks.filter((c) => c.group === g).length]));
  // Each session lists its pages once: the pages of all its checks.
  const bySession = Object.fromEntries(SESSIONS.map((s) => {
    const list = checks.filter((c) => c.session === s);
    return [s, { count: list.length, pages: [...new Set(list.flatMap((c) => c.pages))] }];
  }));
  return { depth, omitted: total - checks.length, generated, checks, byGroup, bySession };
}

// The components found, for findings.json: { url: { id: detail } } and a count of pages per component.
export function componentsSummary(data) {
  const byPage = {};
  const pagesPer = {};
  for (const p of analysedPages(data)) {
    const found = pageComponents(p);
    if (!Object.keys(found).length) continue;
    byPage[p.url] = found;
    for (const id of Object.keys(found)) pagesPer[id] = (pagesPer[id] ?? 0) + 1;
  }
  return { byPage, pagesPer };
}

// The cookie banner over the pages analysed, for the JSON and the terminal. found: false means that none was found
// or that it could not be recognised.
export function cookieBannerSummary(data) {
  const pages = analysedPages(data);
  const withBanner = pages.map((p) => pageComponents(p)['cookie-banner']).filter(Boolean);
  const count = (fn) => withBanner.filter(fn).length;
  if (!withBanner.length) return { found: false, pages: 0, of: pages.length, platforms: [] };
  return {
    found: true,
    pages: withBanner.length,
    of: pages.length,
    platforms: [...new Set(withBanner.map((b) => b.platform))],
    covers: count((b) => b.covers),
    firstInTabOrder: count((b) => b.firstInTabOrder),
    reachableWithKeyboard: count((b) => b.reachableWithKeyboard),
    closableWithKeyboard: count((b) => b.closableWithKeyboard === true),
    notClosableWithKeyboard: count((b) => b.closableWithKeyboard === false),
  };
}
