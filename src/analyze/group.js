// Groups the findings of all pages by rule and component and finds shared templates (CLAUDE.md, 6.3).
import { normalizeFindings } from './normalize.js';
import { normalizeSelector } from './selectors.js';
import { computeImpact } from './impact.js';
import { effortOf } from './effort.js';
import { scoreOf } from './priority.js';
import { TEMPLATE_THRESHOLD, TEMPLATE_MIN_PAGES } from './weights.js';

const MAX_EXAMPLES = 5;
const IMPACT_RANK = { minor: 1, moderate: 2, serious: 3, critical: 4 };

function build({ rule, scope, type, component, kind, context, byPage, meta, total, criticalUrls }) {
  const pages = [...byPage.keys()].sort();
  const elements = pages.flatMap((page) => byPage.get(page).map((e) => ({ ...e, page })));
  const axeImpact = pages.map((p) => meta.pageImpact.get(`${rule}\0${p}`)).reduce((a, b) => ((IMPACT_RANK[b] ?? 0) > (IMPACT_RANK[a] ?? 0) ? b : a), 'minor');
  const impact = computeImpact(rule, axeImpact, {
    onCriticalPage: pages.some((p) => criticalUrls.has(p)),
    inForm: elements.some((e) => e.inForm),
    inNav: elements.some((e) => e.inNav),
  });
  // A template fix is made in the template, so a Content rule becomes Structure there.
  const baseEffort = effortOf(rule);
  const effortFromTemplate = kind === 'template' && baseEffort === 'content';
  const effort = effortFromTemplate ? 'structure' : baseEffort;
  const first = meta.ruleInfo.get(rule);
  return {
    id: kind === 'rule' ? `${rule}:rest${context ? ':' + context : ''}` : `${rule}:${scope}:${type ? type + ':' : ''}${component}`,
    rule,
    kind, // 'template' (one shared component) or 'rule' (everything else of the rule)
    scope, // 'global' | 'type' | 'repeated' | 'single' | null (--page: no template detection)
    ...(type && { type }),
    ...(component && { component }),
    ...(context && { context }), // 'form' or 'nav': elements in a form or in the main navigation are their own finding
    wcag: first.wcag,
    relatedWcag: meta.related.get(rule) ?? first.relatedWcag,
    ...(first.own && { own: true }), // our own check, not an axe rule
    level: first.level,
    help: first.help,
    helpUrl: first.helpUrl ?? null,
    axeImpact,
    impact: impact.level,
    baseImpact: impact.baseLevel,
    impactRaised: impact.raised,
    impactReasons: impact.reasons,
    effort,
    ...(effortFromTemplate && { effortFromTemplate }),
    pages,
    pageCount: pages.length,
    totalPages: total,
    occurrences: elements.length,
    viewports: [...new Set(elements.flatMap((e) => e.viewports))],
    examples: elements.slice(0, MAX_EXAMPLES).map(({ selector, html, page, viewports }) => ({ selector, html, page, viewports })),
    score: scoreOf(impact.level, scope, effort),
  };
}

// Returns { pageFindings, findings } (findings unsorted: see priority.js).
export function groupFindings(data, { criticalUrls = new Set() } = {}) {
  const pageFindings = normalizeFindings(data);
  const analysed = data.pages.filter((p) => !p.skipped && p.results.some((r) => !r.error));
  const total = analysed.length;
  const detectTemplates = data.mode !== 'page';

  // Pages of each type (the made-up 404 URL counts for the total, not for any type).
  const typeOf = new Map(analysed.map((p) => [p.url, p.type]));
  const typeCounts = new Map();
  for (const p of analysed) if (p.type && p.type !== 'not-found') typeCounts.set(p.type, (typeCounts.get(p.type) ?? 0) + 1);

  const meta = { pageImpact: new Map(), ruleInfo: new Map(), related: new Map() };
  // rule -> component -> page -> elements
  const rules = new Map();
  for (const f of pageFindings) {
    meta.pageImpact.set(`${f.rule}\0${f.page}`, f.axeImpact);
    if (!meta.ruleInfo.has(f.rule)) meta.ruleInfo.set(f.rule, f);
    meta.related.set(f.rule, [...new Set([...(meta.related.get(f.rule) ?? []), ...f.relatedWcag])].sort());
    if (!rules.has(f.rule)) rules.set(f.rule, new Map());
    const comps = rules.get(f.rule);
    for (const e of f.elements) {
      const key = normalizeSelector(e.selector);
      if (!comps.has(key)) comps.set(key, new Map());
      const pages = comps.get(key);
      if (!pages.has(f.page)) pages.set(f.page, []);
      pages.get(f.page).push(e);
    }
  }

  const findings = [];
  for (const [rule, comps] of rules) {
    const rest = new Map(); // page -> elements not covered by a template finding
    for (const [component, byPage] of comps) {
      const covered = new Set();
      if (detectTemplates && total >= TEMPLATE_MIN_PAGES && byPage.size / total >= TEMPLATE_THRESHOLD) {
        findings.push(build({ rule, scope: 'global', component, kind: 'template', byPage, meta, total, criticalUrls }));
        byPage.forEach((_, page) => covered.add(page));
      } else if (detectTemplates) {
        for (const [type, count] of typeCounts) {
          if (count < TEMPLATE_MIN_PAGES) continue;
          const inType = new Map([...byPage].filter(([page]) => typeOf.get(page) === type));
          if (inType.size / count >= TEMPLATE_THRESHOLD) {
            findings.push(build({ rule, scope: 'type', type, component, kind: 'template', byPage: inType, meta, total, criticalUrls }));
            inType.forEach((_, page) => covered.add(page));
          }
        }
      }
      for (const [page, elements] of byPage) {
        if (covered.has(page)) continue;
        if (!rest.has(page)) rest.set(page, []);
        rest.get(page).push(...elements);
      }
    }
    // Elements in a form or in the main navigation are a finding of their own, so the one-level raise
    // only affects them and not the content elements of the same rule.
    const contextOf = (e) => (e.inForm ? 'form' : e.inNav ? 'nav' : null);
    for (const context of [null, 'nav', 'form']) {
      const part = new Map();
      for (const [page, elements] of rest) {
        const chosen = elements.filter((e) => contextOf(e) === context);
        if (chosen.length) part.set(page, chosen);
      }
      if (!part.size) continue;
      const scope = !detectTemplates ? null : part.size >= 2 ? 'repeated' : 'single';
      findings.push(build({ rule, scope, kind: 'rule', context, byPage: part, meta, total, criticalUrls }));
    }
  }
  return { pageFindings, findings };
}
