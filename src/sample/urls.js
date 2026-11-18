// URL normalisation and same-site checks for the sample (CLAUDE.md, section 5.1).

const TRACKING_PARAMS = /^(utm_.*|fbclid|gclid|dclid|msclkid|yclid|mc_cid|mc_eid|igshid|_ga|_gl|_hsenc|_hsmi)$/i;

const stripWww = (host) => host.toLowerCase().replace(/^www\./, '');

// Returns a clean absolute http(s) URL, or null. `scheme` forces http or https (the entered URL's).
export function normalizeUrl(input, { base, scheme } = {}) {
  let url;
  try {
    url = new URL(input, base);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  if (scheme) url.protocol = scheme;
  url.hash = '';
  url.hostname = url.hostname.toLowerCase();
  const kept = [...url.searchParams.entries()].filter(([name]) => !TRACKING_PARAMS.test(name));
  kept.sort(([a], [b]) => a.localeCompare(b));
  url.search = '';
  for (const [name, value] of kept) url.searchParams.append(name, value);
  url.pathname = url.pathname.replace(/\/{2,}/g, '/');
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
  return url.href;
}

// Same page whatever the scheme, "www." or trailing slash.
export function urlKey(input) {
  const url = new URL(input);
  return `${stripWww(url.host)}${url.pathname}${url.search}`;
}

export function sameSite(a, b) {
  return stripWww(new URL(a).host) === stripWww(new URL(b).host);
}

const DOCUMENT_EXT = /\.(pdf|docx?|xlsx?|pptx?|odt|ods|odp|rtf|csv|txt|epub|zip)$/i;
const NON_HTML_EXT = /\.(jpe?g|png|gif|webp|avif|svg|ico|bmp|mp[34]|webm|mov|avi|wav|ogg|css|js|mjs|json|xml|woff2?|ttf|otf|gz|rar|7z)$/i;

// 'document' (listed for later), 'other' (ignored) or 'page' (may be HTML).
export function classifyUrl(input) {
  const { pathname } = new URL(input);
  if (DOCUMENT_EXT.test(pathname)) return 'document';
  if (NON_HTML_EXT.test(pathname)) return 'other';
  return 'page';
}
