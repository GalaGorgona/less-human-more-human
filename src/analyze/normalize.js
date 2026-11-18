import { RELATED_WCAG } from './explanations.js';

// Turns the raw axe results into findings: one per rule, with both viewports merged.
// No grouping across pages and no priority yet (that is a later phase).

const IMPACT_RANK = { minor: 1, moderate: 2, serious: 3, critical: 4 };

// axe tags such as "wcag143" or "wcag2411" name a success criterion: 1.4.3, 2.4.11.
export function wcagFromTags(tags) {
  return tags
    .map((tag) => /^wcag(\d)(\d)(\d{1,2})$/.exec(tag))
    .filter(Boolean)
    .map((m) => `${m[1]}.${m[2]}.${m[3]}`);
}

// "wcag2aa", "wcag21aa", "wcag22aa" are AA; "wcag2a", "wcag21a" are A.
export function levelFromTags(tags) {
  return tags.some((tag) => /^wcag2\d?aa$/.test(tag)) ? 'AA' : 'A';
}

function selectorOf(node) {
  return node.target.map((part) => (Array.isArray(part) ? part.join(' ') : part)).join(' >>> ');
}

// One finding per rule and per page, with the viewports of that page merged.
// Grouping the same rule across pages is the next phase.
export function normalizeFindings(data) {
  const findings = [];
  for (const page of data.pages) {
    findings.push(...normalizePage(page));
  }
  return findings.sort((a, b) => a.rule.localeCompare(b.rule) || a.page.localeCompare(b.page));
}

function normalizePage(page) {
  const scanned = page.results.filter((r) => !r.error);
  const byRule = new Map();

  for (const result of scanned) {
    for (const violation of result.violations) {
      let finding = byRule.get(violation.id);
      if (!finding) {
        finding = {
          id: `${violation.id}@${page.url}`,
          rule: violation.id,
          page: page.url,
          help: violation.help,
          helpUrl: violation.helpUrl,
          wcag: wcagFromTags(violation.tags),
          relatedWcag: [...(violation.relatedWcag ?? RELATED_WCAG[violation.id] ?? [])],
          ...(violation.own && { own: true }),
          level: levelFromTags(violation.tags),
          axeImpact: violation.impact,
          viewports: [],
          inAllViewports: false,
          elements: [],
        };
        byRule.set(violation.id, finding);
      }
      for (const w of violation.relatedWcag ?? []) if (!finding.relatedWcag.includes(w)) finding.relatedWcag.push(w);
      if ((IMPACT_RANK[violation.impact] ?? 0) > (IMPACT_RANK[finding.axeImpact] ?? 0)) {
        finding.axeImpact = violation.impact;
      }
      finding.viewports.push(result.viewport);
      for (const node of violation.nodes) {
        const selector = selectorOf(node);
        let element = finding.elements.find((e) => e.selector === selector);
        if (!element) {
          element = { selector, html: node.html, viewports: [], inForm: false, inNav: false };
          finding.elements.push(element);
        }
        if (!element.viewports.includes(result.viewport)) element.viewports.push(result.viewport);
        element.inForm ||= !!node.lhmh?.inForm;
        element.inNav ||= !!node.lhmh?.inNav;
      }
    }
  }

  const findings = [...byRule.values()];
  for (const f of findings) f.inAllViewports = f.viewports.length === scanned.length;
  return findings;
}

export function countByImpact(findings) {
  const counts = {};
  for (const f of findings) counts[f.axeImpact] = (counts[f.axeImpact] ?? 0) + 1;
  return counts;
}

export const IMPACTS_BY_SEVERITY = ['critical', 'serious', 'moderate', 'minor'];
