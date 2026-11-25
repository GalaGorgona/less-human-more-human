// Effort type of each axe rule (CLAUDE.md, section 6.2): who fixes it.
const TYPES = {
  // Whoever edits the website, without programming.
  content: ['image-alt', 'link-name', 'document-title', 'object-alt', 'audio-caption', 'video-caption', 'p-as-heading'],
  // A CSS change.
  style: ['color-contrast', 'link-in-text-block', 'target-size', 'avoid-inline-spacing', 'css-orientation-lock'],
  // JavaScript development.
  interaction: ['nested-interactive', 'aria-hidden-focus', 'frame-focusable-content', 'scrollable-region-focusable', 'no-autoplay-audio', 'server-side-image-map', 'meta-refresh'],
  // An HTML change.
  structure: [
    'area-alt', 'aria-allowed-attr', 'aria-braille-equivalent', 'aria-command-name', 'aria-conditional-attr', 'aria-deprecated-role',
    'aria-hidden-body', 'aria-input-field-name', 'aria-meter-name', 'aria-progressbar-name', 'aria-prohibited-attr', 'aria-required-attr',
    'aria-required-children', 'aria-required-parent', 'aria-roledescription', 'aria-roles', 'aria-tab-name', 'aria-toggle-field-name',
    'aria-tooltip-name', 'aria-valid-attr', 'aria-valid-attr-value', 'autocomplete-valid', 'blink', 'button-name', 'bypass',
    'definition-list', 'dlitem', 'duplicate-id-aria', 'form-field-multiple-labels', 'frame-title', 'frame-title-unique', 'html-has-lang',
    'html-lang-valid', 'html-xml-lang-mismatch', 'input-button-name', 'input-image-alt', 'label', 'label-content-name-mismatch', 'list',
    'listitem', 'marquee', 'meta-viewport', 'role-img-alt', 'select-name', 'summary-name', 'svg-img-alt', 'table-fake-caption',
    'td-has-header', 'td-headers-attr', 'th-has-data-cells', 'valid-lang',
  ],
};

export const EFFORT_BY_RULE = Object.fromEntries(Object.entries(TYPES).flatMap(([type, rules]) => rules.map((r) => [r, type])));
// Our own checks, which are not axe rules.
export const OWN_EFFORT = { 'lhmh-menu-outside-nav': 'structure', 'lhmh-skip-link-broken': 'structure', 'lhmh-focus-invisible': 'style', 'lhmh-focus-offscreen': 'interaction' };

// A rule that is not in the table (a newer axe-core) counts as Structure; a test keeps the table complete.
export const effortOf = (rule) => EFFORT_BY_RULE[rule] ?? OWN_EFFORT[rule] ?? 'structure';
