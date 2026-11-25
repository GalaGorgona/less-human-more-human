// Catalogue of manual checks (CLAUDE.md, section 8). Texts live in the language files:
// manual.<id>.name, manual.<id>.do (what to do) and manual.<id>.expect (what must happen).
//
// group: where the check appears in the list.
// when:  'always' | 'exists' (always in "check if it exists") | a component id | 'multilingual' | 'process'.
// fallback: 'exists' means that, without the signal, the check goes to "check if it exists" instead of disappearing.
// pages: which pages to check: 'keyboard' (main pages, critical path and one page per page type), 'main' (home and critical path),
//        'process' (critical path, or the home), 'sample' (any page of the sample), 'detected' (pages where the component was found).
const c = (id, group, when, wcag, pages, extra = {}) => ({ id, group, when, wcag, pages, ...extra });

export const CHECKS = [
  // Section 8.1: on every site
  c('kb-tab-walk', 'keyboard', 'always', ['2.1.1', '2.4.3'], 'keyboard'),
  c('kb-skip-link', 'keyboard', 'always', ['2.4.1'], 'keyboard'),
  c('kb-focus-visible', 'keyboard', 'always', ['2.4.7', '2.4.11'], 'keyboard'),
  c('kb-focus-order', 'keyboard', 'always', ['2.4.3', '1.3.2'], 'keyboard'),
  c('kb-activate', 'keyboard', 'always', ['2.1.1'], 'keyboard'),
  c('kb-menus', 'keyboard', 'always', ['2.1.1', '4.1.2'], 'keyboard'),
  c('kb-escape', 'keyboard', 'always', ['2.1.2', '2.4.3'], 'keyboard'),
  c('kb-no-traps', 'keyboard', 'always', ['2.1.2'], 'keyboard'),
  c('kb-no-context-change', 'keyboard', 'always', ['3.2.1'], 'keyboard'),
  c('zoom-200', 'zoom', 'always', ['1.4.4'], 'main'),
  c('reflow-320', 'zoom', 'always', ['1.4.10'], 'main'),
  c('text-spacing', 'zoom', 'always', ['1.4.12'], 'main'),
  c('alt-quality', 'content', 'always', ['1.1.1'], 'sample'),
  c('link-purpose', 'content', 'always', ['2.4.4'], 'sample'),
  c('headings-outline', 'content', 'always', ['1.3.1', '2.4.6'], 'sample'),
  c('color-only', 'content', 'always', ['1.4.1'], 'sample'),
  c('screen-reader-nvda', 'screenreader', 'always', ['1.3.1', '1.3.2', '4.1.2', '4.1.3'], 'process'),
  c('screen-reader-voiceover', 'screenreader', 'always', ['4.1.2', '4.1.3'], 'process'),
  c('mobile-journey', 'mobile', 'always', ['2.5.8', '1.3.4', '2.5.1'], 'process'),
  c('forced-colors', 'display', 'always', ['1.4.11'], 'main'),
  c('reduced-motion', 'display', 'always', ['2.2.2'], 'main'),
  c('hover-focus-content', 'display', 'always', ['1.4.13'], 'main'),
  c('consistency', 'consistency', 'always', ['3.2.3', '3.2.4', '3.2.6'], 'main'),
  // More checks on every site, so that every criterion has a way to be checked (section 7.9)
  c('sensory-instructions', 'more', 'always', ['1.3.3'], 'sample'),
  c('images-of-text', 'more', 'always', ['1.4.5'], 'sample'),
  c('flashing', 'more', 'always', ['2.3.1'], 'sample'),
  c('multiple-ways', 'more', 'always', ['2.4.5'], 'main'),
  c('pointer-cancel', 'more', 'always', ['2.5.2'], 'sample'),
  c('non-text-contrast', 'more', 'always', ['1.4.11'], 'sample'),
  // Section 8.2: when the component is detected
  c('form-errors', 'component', 'form', ['3.3.1', '3.3.3', '4.1.3'], 'detected'),
  c('form-on-input', 'component', 'form', ['3.2.2'], 'detected'),
  c('modal-focus', 'component', 'modal', ['2.1.2', '2.4.3', '4.1.2'], 'detected'),
  c('carousel', 'component', 'carousel', ['2.2.2', '2.1.1', '4.1.2', '2.5.7'], 'detected'),
  c('video-captions', 'component', 'video', ['1.2.2'], 'detected'),
  c('video-alternative', 'component', 'video', ['1.2.1', '1.2.3', '1.2.5'], 'detected'),
  c('video-controls', 'component', 'video', ['1.4.2', '2.1.1'], 'detected'),
  c('video-background', 'component', 'video-background', ['2.2.2'], 'detected'),
  c('audio-alternative', 'component', 'audio', ['1.2.1'], 'detected'),
  c('audio-autoplay', 'component', 'autoplay-media', ['1.4.2'], 'detected'),
  c('date-range', 'component', 'date-range', ['2.1.1', '2.5.7'], 'detected'),
  c('embed-focus', 'component', 'embed', ['2.1.2', '4.1.2', '1.1.1', '2.5.7'], 'detected'),
  c('cookie-banner', 'component', 'cookie-banner', ['2.1.1', '2.4.11', '4.1.2'], 'detected', { fallback: 'exists' }),
  c('third-party-keyboard', 'component', 'third-party', ['2.1.1', '2.1.2'], 'detected'),
  c('language-parts', 'component', 'multilingual', ['3.1.2'], 'sample', { fallback: 'exists' }),
  c('login-captcha', 'component', 'login-captcha', ['3.3.8'], 'detected'),
  c('animations', 'component', 'animations', ['2.2.2'], 'detected'),
  // Checks that need a signal that is not reliable: with the signal, a full check; without it, "check if it exists"
  c('time-limit', 'component', 'time-limit', ['2.2.1'], 'detected', { fallback: 'exists' }),
  c('process-review', 'component', 'process', ['3.3.4', '3.3.7'], 'process', { fallback: 'exists' }),
  // Always in "check if it exists"
  c('shortcuts', 'exists', 'exists', ['2.1.4'], 'sample'),
  c('live-captions', 'exists', 'exists', ['1.2.4'], 'sample'),
  c('motion-actuation', 'exists', 'exists', ['2.5.4'], 'sample'),
];

// The ten work sessions: the checks are done session by session, with the same pages and the same tool open.
export const SESSIONS = ['keyboard', 'zoom', 'color', 'consistency', 'display', 'content', 'forms', 'screenreader', 'mobile', 'exists'];
const SESSION_OF = {
  'kb-tab-walk': 'keyboard', 'kb-skip-link': 'keyboard', 'kb-focus-visible': 'keyboard', 'kb-focus-order': 'keyboard', 'kb-activate': 'keyboard',
  'kb-menus': 'keyboard', 'kb-escape': 'keyboard', 'kb-no-traps': 'keyboard', 'kb-no-context-change': 'keyboard',
  'modal-focus': 'keyboard', 'carousel': 'keyboard', 'date-range': 'keyboard', 'embed-focus': 'keyboard', 'cookie-banner': 'keyboard', 'third-party-keyboard': 'keyboard',
  'zoom-200': 'zoom', 'reflow-320': 'zoom', 'text-spacing': 'zoom',
  'color-only': 'color', 'non-text-contrast': 'color',
  'consistency': 'consistency', 'multiple-ways': 'consistency',
  'forced-colors': 'display', 'reduced-motion': 'display', 'hover-focus-content': 'display', 'animations': 'display', 'flashing': 'display', 'video-background': 'display',
  'alt-quality': 'content', 'link-purpose': 'content', 'headings-outline': 'content', 'sensory-instructions': 'content', 'images-of-text': 'content', 'language-parts': 'content',
  'video-captions': 'content', 'video-alternative': 'content', 'video-controls': 'content', 'audio-alternative': 'content', 'audio-autoplay': 'content',
  'form-errors': 'forms', 'form-on-input': 'forms', 'login-captcha': 'forms', 'process-review': 'forms', 'time-limit': 'forms',
  'screen-reader-nvda': 'screenreader', 'screen-reader-voiceover': 'screenreader',
  'mobile-journey': 'mobile', 'pointer-cancel': 'mobile',
};
// Where the checks that axe could not decide go, by rule; the rest go with the screen reader (they are mostly about ARIA and structure).
const REVIEW_SESSION = {
  'color-contrast': 'color', 'link-in-text-block': 'color', 'label': 'forms', 'video-caption': 'content',
  'scrollable-region-focusable': 'keyboard', 'nested-interactive': 'keyboard', 'aria-hidden-focus': 'keyboard',
};
export function sessionOf(check) {
  if (check.group === 'exists') return 'exists';
  if (check.group === 'review') return REVIEW_SESSION[check.rule] ?? 'screenreader';
  return SESSION_OF[check.id] ?? 'content';
}

// Order of the groups in the list.
export const GROUPS = ['keyboard', 'zoom', 'content', 'screenreader', 'mobile', 'display', 'consistency', 'more', 'component', 'exists', 'review'];
