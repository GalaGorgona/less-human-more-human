// Plain-language explanations live in the language files (rule.<id>.*).
// This list says which rules have one and whether it is still a draft pending review.
export const EXPLAINED_RULES = {
  'image-alt': { draft: false },
  'select-name': { draft: false },
  'color-contrast': { draft: false },
  'html-has-lang': { draft: false },
  'link-name': { draft: false },
  'target-size': { draft: false },
  'lhmh-menu-outside-nav': { draft: false },
  'button-name': { draft: true },
  'label': { draft: true },
  'document-title': { draft: true },
  'heading-order': { draft: true },
  'empty-heading': { draft: true },
  'page-has-heading-one': { draft: true },
  'landmark-one-main': { draft: true },
  'region': { draft: true },
  'bypass': { draft: true },
  'list': { draft: true },
  'listitem': { draft: true },
  'aria-allowed-attr': { draft: true },
  'aria-hidden-focus': { draft: true },
  'aria-valid-attr-value': { draft: true },
  'link-in-text-block': { draft: true },
  'meta-viewport': { draft: true },
  'frame-title': { draft: true },
  'input-image-alt': { draft: true },
  'scrollable-region-focusable': { draft: true },
  'nested-interactive': { draft: true },
  'tabindex': { draft: true },
  'skip-link': { draft: true },
  'landmark-unique': { draft: true },
  'aria-roles': { draft: true },
  'autocomplete-valid': { draft: true },
  'valid-lang': { draft: true },
  'video-caption': { draft: true },
  'svg-img-alt': { draft: true },
  'lhmh-skip-link-broken': { draft: true },
  'lhmh-focus-invisible': { draft: true },
  'lhmh-focus-offscreen': { draft: true },
};

// Extra criteria a rule relates to, besides the ones axe tags. In the coverage matrix they
// are marked "possible failure", never "does not meet" (CLAUDE.md, section 10.4).
export const RELATED_WCAG = {
  'select-name': ['1.3.1', '3.3.2'],
};

// Returns { title, what, who, fix, draft } in the language of `t`, or null if the rule has none.
export function explain(ruleId, t) {
  const meta = EXPLAINED_RULES[ruleId];
  if (!meta) return null;
  return {
    title: t(`rule.${ruleId}.title`),
    what: t(`rule.${ruleId}.what`),
    who: t(`rule.${ruleId}.who`),
    fix: t(`rule.${ruleId}.fix`),
    draft: meta.draft,
  };
}

// WCAG criterion name. In Spanish it is always provisional: no official WCAG 2.2 translation exists.
export function wcagName(id, t) {
  const key = `wcag.${id}`;
  return { id, name: t.has(key) ? t(key) : null, provisional: t.lang === 'es' };
}
