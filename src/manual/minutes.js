// Approximate time of each manual check, in minutes. This is the one file to edit when an estimate is wrong.
// perPage: true means the minutes are per page to check (the check lists its pages).
// Checks that are not listed here use DEFAULT_MINUTES; a test makes sure that no check is missing.
export const DEFAULT_MINUTES = { minutes: 5 };

export const MINUTES = {
  // Keyboard (in the main pages, the critical path and one page per page type)
  'kb-tab-walk': { minutes: 4, perPage: true },
  'kb-skip-link': { minutes: 2 },
  'kb-focus-visible': { minutes: 3, perPage: true },
  'kb-focus-order': { minutes: 3, perPage: true },
  'kb-activate': { minutes: 3, perPage: true },
  'kb-menus': { minutes: 5 },
  'kb-escape': { minutes: 4 },
  'kb-no-traps': { minutes: 4 },
  'kb-no-context-change': { minutes: 2, perPage: true },
  // Zoom and reflow
  'zoom-200': { minutes: 4, perPage: true },
  'reflow-320': { minutes: 5, perPage: true },
  'text-spacing': { minutes: 4 },
  // Content
  'alt-quality': { minutes: 10 },
  'link-purpose': { minutes: 8 },
  'headings-outline': { minutes: 6 },
  'color-only': { minutes: 8 },
  // Screen reader and mobile (per critical path)
  'screen-reader-nvda': { minutes: 30 },
  'screen-reader-voiceover': { minutes: 25 },
  'mobile-journey': { minutes: 20 },
  // Display and movement
  'forced-colors': { minutes: 8 },
  'reduced-motion': { minutes: 5 },
  'hover-focus-content': { minutes: 6 },
  // Consistency
  'consistency': { minutes: 10 },
  // More checks on every site
  'sensory-instructions': { minutes: 5 },
  'images-of-text': { minutes: 6 },
  'flashing': { minutes: 4 },
  'multiple-ways': { minutes: 3 },
  'pointer-cancel': { minutes: 5 },
  'non-text-contrast': { minutes: 10 },
  // Detected components
  'form-errors': { minutes: 10 },
  'form-on-input': { minutes: 4 },
  'modal-focus': { minutes: 6 },
  'carousel': { minutes: 5 },
  'video-captions': { minutes: 5 },
  'video-alternative': { minutes: 6 },
  'video-controls': { minutes: 4 },
  'video-background': { minutes: 3 },
  'audio-alternative': { minutes: 5 },
  'audio-autoplay': { minutes: 2 },
  'date-range': { minutes: 8 },
  'embed-focus': { minutes: 5 },
  'cookie-banner': { minutes: 2 },
  'third-party-keyboard': { minutes: 10 },
  'language-parts': { minutes: 2 },
  'login-captcha': { minutes: 6 },
  'animations': { minutes: 5 },
  // Checks to run only if the thing exists (1-2 minutes each)
  'shortcuts': { minutes: 2 },
  'live-captions': { minutes: 1 },
  'motion-actuation': { minutes: 2 },
  'time-limit': { minutes: 2 },
  'process-review': { minutes: 2 },
  // Axe results that need a person: minutes per rule
  'review': { minutes: 3 },
};
// When the signal is there, the full check replaces the quick one.
export const MINUTES_IF_PRESENT = { 'time-limit': { minutes: 6 }, 'process-review': { minutes: 12 }, 'cookie-banner': { minutes: 6 }, 'language-parts': { minutes: 6 } };

// Checks that the tool helps with (CLAUDE.md, 8.3): the mechanical part is done, so the person only needs to judge.
// These minutes replace the ones above when the assisted check ran.
export const MINUTES_ASSISTED = {
  'kb-tab-walk': { minutes: 2, perPage: true },
  'kb-no-traps': { minutes: 2 },
  'kb-focus-visible': { minutes: 1.5, perPage: true },
  'kb-no-context-change': { minutes: 1, perPage: true },
  'kb-skip-link': { minutes: 1 },
  'reflow-320': { minutes: 2, perPage: true },
  'alt-quality': { minutes: 6 },
  'link-purpose': { minutes: 4 },
  'headings-outline': { minutes: 3 },
};
