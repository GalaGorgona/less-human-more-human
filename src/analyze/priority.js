// Score, order and "Por dónde empezar" (CLAUDE.md, sections 6.4 and 6.5).
import { IMPACT_WEIGHT, EFFORT_COST, SCOPE_FACTOR, START_HERE_COUNT } from './weights.js';
import { LEVELS } from './impact.js';

// impact weight x scope factor / effort cost. A shared template is worth more; a costly fix, less.
export function scoreOf(level, scope, effort) {
  const value = (IMPACT_WEIGHT[level] * (SCOPE_FACTOR[scope] ?? 1)) / EFFORT_COST[effort];
  return Math.round(value * 100) / 100;
}

const SCOPE_ORDER = { global: 0, type: 1, repeated: 2, single: 3 };

// Report order: blockers, then serious, then moderate and minor. Inside each: templates first,
// then lower effort, then more pages. Moderate comes before minor.
export function compareForReport(a, b) {
  const tier = (f) => Math.min(LEVELS.indexOf(f.impact), 2);
  return (
    tier(a) - tier(b) ||
    (tier(a) === 2 ? LEVELS.indexOf(a.impact) - LEVELS.indexOf(b.impact) : 0) ||
    (SCOPE_ORDER[a.scope] ?? 3) - (SCOPE_ORDER[b.scope] ?? 3) ||
    EFFORT_COST[a.effort] - EFFORT_COST[b.effort] ||
    b.pageCount - a.pageCount ||
    a.id.localeCompare(b.id)
  );
}

export function compareByScore(a, b) {
  return b.score - a.score || LEVELS.indexOf(a.impact) - LEVELS.indexOf(b.impact) || b.pageCount - a.pageCount || a.id.localeCompare(b.id);
}

// "Where to start": findings of the same rule and the same template (same scope and page type) are
// one entry, because they are fixed together. The full list keeps them apart. Entry score: the best of its findings.
export function startHere(findings, count = START_HERE_COUNT) {
  const entries = new Map();
  for (const f of [...findings].sort(compareByScore)) {
    const key = f.kind === 'template' ? `${f.rule}\0${f.scope}\0${f.type ?? ''}` : f.id;
    const e = entries.get(key);
    if (!e) {
      entries.set(key, { ...f, ids: [f.id], components: f.component ? [f.component] : [] });
      continue;
    }
    e.ids.push(f.id);
    if (f.component) e.components.push(f.component);
    e.pages = [...new Set([...e.pages, ...f.pages])].sort();
    e.pageCount = e.pages.length;
    e.occurrences += f.occurrences;
    e.viewports = [...new Set([...e.viewports, ...f.viewports])];
    e.examples = [...e.examples, ...f.examples].slice(0, 5);
  }
  return [...entries.values()].slice(0, count).map(({ id, component, ...rest }) => rest);
}
