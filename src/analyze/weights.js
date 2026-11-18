// Numbers behind "Por dónde empezar" (CLAUDE.md, section 6.5). Edit them here: the logic does not change.
export const IMPACT_WEIGHT = { blocker: 8, serious: 4, moderate: 2, minor: 1 };
export const EFFORT_COST = { content: 1, style: 2, structure: 3, interaction: 5 };
// Fixing a shared template once corrects many pages; a one-off fix corrects one.
export const SCOPE_FACTOR = { global: 3, type: 2, repeated: 1.5, single: 1 };

export const TEMPLATE_THRESHOLD = 0.8; // share of pages (of all, or of one page type)
export const TEMPLATE_MIN_PAGES = 3; // fewer pages than this: no template, just "repeated"
export const START_HERE_COUNT = 5;
