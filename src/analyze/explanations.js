// Plain-language explanations live in the language files (rule.<id>.*).
// This list says which rules have one and that they are still first drafts to review.
export const EXPLAINED_RULES = {
  'image-alt': { draft: true },
  'select-name': { draft: true },
  'color-contrast': { draft: true },
  'html-has-lang': { draft: true },
  'link-name': { draft: true },
  'target-size': { draft: true },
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
