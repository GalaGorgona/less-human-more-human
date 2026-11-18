// Third-party providers we recognise (CLAUDE.md, 7.10). Editable: add a provider by adding a line.
// hosts: the provider's domains (a host matches itself and its subdomains). path: optional, for shared domains such as google.com/maps.
// kind: booking | payment | chat | map | reviews | video | social | overlay | consent | analytics.
const p = (name, kind, hosts, path) => ({ name, kind, hosts, ...(path && { path }) });

export const PROVIDERS = [
  // Hotel booking engines
  p('SiteMinder', 'booking', ['siteminder.com', 'thebookingbutton.com', 'direct-book.com']),
  p('Cloudbeds', 'booking', ['cloudbeds.com']),
  p('Mirai', 'booking', ['mirai.com', 'mirai.es']),
  p('Roiback', 'booking', ['roiback.com']),
  p('D-EDGE', 'booking', ['d-edge.com', 'availpro.com']),
  p('SynXis', 'booking', ['synxis.com', 'travelclick.com']),
  p('Mews', 'booking', ['mews.com', 'mewsystems.com']),
  p('Booking.com', 'booking', ['booking.com']),
  p('Amelia', 'booking', ['ameliabooking.com']),
  p('Calendly', 'booking', ['calendly.com']),
  p('Fresha', 'booking', ['fresha.com']),
  // Payments
  p('Redsys', 'payment', ['redsys.es']),
  p('Stripe', 'payment', ['stripe.com', 'stripe.network']),
  p('PayPal', 'payment', ['paypal.com', 'paypalobjects.com']),
  p('Adyen', 'payment', ['adyen.com']),
  p('Mollie', 'payment', ['mollie.com']),
  p('Klarna', 'payment', ['klarna.com']),
  p('Square', 'payment', ['squareup.com', 'square.site']),
  // Chat and support
  p('Intercom', 'chat', ['intercom.io', 'intercomcdn.com']),
  p('Tawk.to', 'chat', ['tawk.to']),
  p('Crisp', 'chat', ['crisp.chat']),
  p('Zendesk', 'chat', ['zdassets.com', 'zendesk.com']),
  p('Drift', 'chat', ['drift.com', 'driftt.com']),
  p('LiveChat', 'chat', ['livechatinc.com']),
  p('Tidio', 'chat', ['tidio.co']),
  p('HubSpot chat', 'chat', ['hubspot.com', 'hs-scripts.com', 'usemessages.com']),
  // Maps
  p('Google Maps', 'map', ['maps.googleapis.com', 'maps.gstatic.com']),
  p('Google Maps', 'map', ['google.com', 'google.es'], /^\/maps/),
  p('OpenStreetMap', 'map', ['openstreetmap.org']),
  p('Mapbox', 'map', ['mapbox.com']),
  // Reviews
  p('Tripadvisor', 'reviews', ['tripadvisor.com', 'tripadvisor.es', 'tripadvisor.co.uk']),
  p('Trustpilot', 'reviews', ['trustpilot.com']),
  p('Elfsight', 'reviews', ['elfsight.com', 'elfsightcdn.com']),
  p('Yotpo', 'reviews', ['yotpo.com']),
  p('Reviews.io', 'reviews', ['reviews.io']),
  p('Feefo', 'reviews', ['feefo.com']),
  p('Revinate', 'reviews', ['revinate.com']),
  // Video embeds and social
  p('YouTube', 'video', ['youtube.com', 'youtube-nocookie.com', 'youtu.be']),
  p('Vimeo', 'video', ['vimeo.com']),
  p('Facebook', 'social', ['facebook.com']),
  p('Instagram', 'social', ['instagram.com']),
  p('X (Twitter)', 'social', ['twitter.com', 'x.com']),
  p('LinkedIn', 'social', ['linkedin.com']),
  // Accessibility overlays: they do not replace fixing the page and can interfere with screen readers
  p('UserWay', 'overlay', ['userway.org']),
  p('accessiBe', 'overlay', ['accessibe.com', 'acsbapp.com', 'acsbap.com']),
  p('AudioEye', 'overlay', ['audioeye.com']),
  p('EqualWeb', 'overlay', ['equalweb.com', 'nagich.co.il', 'nagich.com']),
  // Cookie consent and analytics (not part of the visible experience, but they run on the page)
  p('Cookiebot', 'consent', ['cookiebot.com']),
  p('OneTrust', 'consent', ['onetrust.com', 'cookielaw.org']),
  p('Google Tag Manager', 'analytics', ['googletagmanager.com']),
  p('Google Analytics', 'analytics', ['google-analytics.com', 'analytics.google.com']),
  p('Hotjar', 'analytics', ['hotjar.com']),
  p('Meta Pixel', 'analytics', ['facebook.net']),
];

// Kinds that are part of what a person sees and uses; the rest only run in the background.
export const VISIBLE_KINDS = ['booking', 'payment', 'chat', 'map', 'reviews', 'video', 'social', 'overlay'];

const hostMatches = (host, domain) => host === domain || host.endsWith(`.${domain}`);

// { name, kind } for a URL, or null when the domain is not in the list. A rule with a path wins over one for the whole domain.
export function classifyUrl(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.toLowerCase();
  const rules = [...PROVIDERS].sort((a, b) => Number(!!b.path) - Number(!!a.path));
  for (const r of rules) {
    if (r.hosts.some((h) => hostMatches(host, h)) && (!r.path || r.path.test(u.pathname))) return { name: r.name, kind: r.kind };
  }
  return null;
}

const SECOND_LEVEL = new Set(['co.uk', 'com.es', 'org.uk', 'com.au', 'co.jp', 'com.br', 'com.mx', 'co.nz', 'org.es', 'gob.es']);

// "www.shop.example.co.uk" -> "example.co.uk". Not a full public-suffix list: enough to tell sites apart.
export function registrableDomain(host) {
  const h = host.toLowerCase();
  const parts = h.split('.');
  if (parts.length <= 2 || /^\d+(\.\d+){3}$/.test(h)) return h;
  const last2 = parts.slice(-2).join('.');
  return SECOND_LEVEL.has(last2) ? parts.slice(-3).join('.') : last2;
}

export function isThirdParty(url, siteHost) {
  try {
    return registrableDomain(new URL(url).hostname) !== registrableDomain(siteHost);
  } catch {
    return false;
  }
}
