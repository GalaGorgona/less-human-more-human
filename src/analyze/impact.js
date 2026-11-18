// Impact levels (CLAUDE.md, section 6.1).
export const LEVELS = ['blocker', 'serious', 'moderate', 'minor']; // most severe first

// axe-core's impact words mapped to our levels.
const FROM_AXE = { critical: 'blocker', serious: 'serious', moderate: 'moderate', minor: 'minor' };

// Rules where axe's impact does not match the real effect (auditor's criterion).
// Anything not listed here uses the mapping above.
export const RULE_IMPACT = {
  'html-has-lang': 'serious', // axe already says serious; written down so it stays Grave if axe changes
  'link-name': 'blocker', // a link without a name blocks like a button without one
  'image-alt': 'serious', // informative images: hard, rarely blocking; image links and buttons are covered by link-name and button-name
  'meta-viewport': 'serious', // blocking zoom makes reading very hard for low vision
  'target-size': 'moderate', // 2.5.8 has many exceptions and axe only detects it in part
};

export function baseLevel(rule, axeImpact) {
  return RULE_IMPACT[rule] ?? FROM_AXE[axeImpact] ?? 'minor';
}

const raise = (level) => LEVELS[Math.max(0, LEVELS.indexOf(level) - 1)];

// Starts from the base level and goes up one level at most, whatever number of reasons apply.
// facts: { scope, onCriticalPage, inForm, inNav }
export function computeImpact(rule, axeImpact, facts) {
  const base = baseLevel(rule, axeImpact);
  const reasons = [];
  if (facts.onCriticalPage) reasons.push('critical-page');
  if (facts.inForm) reasons.push('form');
  if (facts.inNav) reasons.push('main-nav');
  if (facts.scope === 'global' || facts.scope === 'type') reasons.push('template');
  const level = reasons.length ? raise(base) : base;
  return { level, baseLevel: base, raised: level !== base, reasons };
}
