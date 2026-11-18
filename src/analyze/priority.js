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

export function startHere(findings, count = START_HERE_COUNT) {
  return [...findings].sort(compareByScore).slice(0, count);
}
