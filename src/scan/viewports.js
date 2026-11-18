// Viewport definitions (CLAUDE.md, section 5).
// The mobile one emulates a touch phone so sites serve their mobile version.
export const VIEWPORTS = {
  mobile: {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 3,
  },
  desktop: {
    viewport: { width: 1366, height: 768 },
    isMobile: false,
    hasTouch: false,
    deviceScaleFactor: 1,
  },
};

// Built from the real Chromium version: a made-up version gets blocked by some servers.
export function mobileUserAgent(browserVersion) {
  const major = browserVersion.split('.')[0];
  return `Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Mobile Safari/537.36`;
}

export function viewportNames(option) {
  if (option === 'both') return ['mobile', 'desktop'];
  if (option in VIEWPORTS) return [option];
  throw new Error(`Invalid viewport "${option}". Use mobile, desktop or both.`);
}
