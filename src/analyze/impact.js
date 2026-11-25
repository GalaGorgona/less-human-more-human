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
  'lhmh-menu-outside-nav': 'moderate', // our own check (CLAUDE.md, 6.6): the menu works, it is just not announced as navigation
  'lhmh-skip-link-broken': 'serious', // keyboard users must cross the whole menu on every page
  'lhmh-focus-invisible': 'serious', // the person does not know where they are (2.4.7)
  'lhmh-focus-offscreen': 'serious', // the focus is lost off screen
};

export function baseLevel(rule, axeImpact) {
  return RULE_IMPACT[rule] ?? FROM_AXE[axeImpact] ?? 'minor';
}

// Raises go up one level and stop at Serious: only the rule itself makes something a Blocker.
const raise = (level) => (LEVELS.indexOf(level) <= LEVELS.indexOf('serious') ? level : LEVELS[LEVELS.indexOf(level) - 1]);

// Starts from the base level and goes up one level at most, whatever number of reasons apply.
// The scope is not a reason: it already counts in the score (CLAUDE.md, 6.5).
// facts: { onCriticalPage, inForm, inNav }
export function computeImpact(rule, axeImpact, facts) {
  const base = baseLevel(rule, axeImpact);
  const reasons = [];
  if (facts.onCriticalPage) reasons.push('critical-page');
  if (facts.inForm) reasons.push('form');
  if (facts.inNav) reasons.push('main-nav');
  const level = reasons.length ? raise(base) : base;
  const raised = level !== base;
  return { level, baseLevel: base, raised, reasons: raised ? reasons : [] }; // reasons only when they changed something
}
