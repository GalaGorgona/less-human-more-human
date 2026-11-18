// Detects the components that decide which manual checks apply (CLAUDE.md, sections 8.2 and 7.10).
// It returns { id: detail } with only the components found, and `menuOutsideNav` apart, for the own finding.

// Text patterns of cookie banners, in Spanish, English, Catalan and Italian (as strings: they are also used inside the page).
export const COOKIE_PATTERNS = {
  words: 'cookie|galet(a|es)|consent|privacidad|privacitat|privacy|riservatezza|gdpr|rgpd|rastre|tracking',
  accept: '\\b(accept|agree|allow|got it|ok|okay)\\b|acept|permitir|de acuerdo|entendido|accepta|d.acord|acconsent|accett|va bene|consenti|continuar|continua',
  reject: 'reject|decline|refuse|deny|only (the )?(necessary|essential)|necessary only|rechaz|denegar|solo (las )?(necesarias|esenciales)|rebut|nom[eé]s (les )?necess|rifiut|solo (i )?necessari|nega',
  config: 'settings|preferences|customi[sz]e|manage|configur|personaliz|preferencias|ajustes|gestion|administrar|opciones|prefer[eè]ncies|configuraci|impostazioni|preferenze|gestisci|personalizza',
};

// `probeComponents` runs inside the page, so it must not use anything from this module except what it is given.
export function probeComponents(patterns) {
  const $$ = (sel, root = document) => { try { return [...root.querySelectorAll(sel)]; } catch { return []; } };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && (r.width > 0 || r.height > 0);
  };
  const hostOf = (src) => { try { return new URL(src, location.href).hostname; } catch { return ''; } };
  const foreign = (src) => { const h = hostOf(src); return !!h && h !== location.hostname; };
  const out = {};
  const found = (id, detail = {}) => { out[id] = detail; };

  // Forms: form elements with visible fields, and groups of fields with a submit button but no form element.
  const FIELD = 'input:not([type=hidden]):not([type=search]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]), select, textarea';
  const forms = $$('form').filter((f) => f.getAttribute('role') !== 'search' && $$(FIELD, f).some(visible));
  const groups = new Set();
  for (const button of $$('button, input[type=submit]').filter((b) => !b.closest('form') && (b.type === 'submit' || b.tagName === 'BUTTON'))) {
    let box = button.parentElement;
    for (let depth = 0; box && box !== document.body && depth < 5; depth++, box = box.parentElement) {
      if ($$(FIELD, box).some((f) => !f.closest('form') && visible(f))) { groups.add(box); break; }
    }
  }
  if (forms.length || groups.size) found('form', { count: forms.length + groups.size, forms: forms.length, groups: groups.size });

  // Modals and what opens them.
  const dialogs = $$('dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"]');
  const openers = $$('[aria-haspopup="dialog"], [data-toggle="modal"], [data-bs-toggle="modal"], [data-modal], [data-micromodal-trigger], [data-fancybox], [rel="modal:open"], [data-remodal-target], [data-a11y-dialog-show]');
  if (dialogs.length || openers.length) found('modal', { count: dialogs.length + openers.length, dialogs: dialogs.length, openers: openers.length });

  const carousels = $$('[aria-roledescription="carousel"], .swiper, .swiper-container, .slick-slider, .splide, .owl-carousel, .flickity-enabled, .glide, [class*="carousel"]');
  if (carousels.length) found('carousel', { count: carousels.length });

  // Video: a looping muted video that starts by itself is a background video (2.2.2); the rest is normal video.
  const videos = $$('video');
  const isBackground = (v) => v.autoplay && !v.controls && (v.loop || v.muted);
  const background = videos.filter(isBackground);
  const embeddedVideos = $$('iframe').filter((f) => /youtube|youtu\.be|vimeo|dailymotion|wistia/i.test(f.src || f.getAttribute('data-src') || ''));
  const normal = videos.filter((v) => !isBackground(v)).length + embeddedVideos.length;
  if (normal) found('video', { count: normal });
  if (background.length) found('video-background', { count: background.length });
  const audio = $$('audio');
  if (audio.length) found('audio', { count: audio.length });
  const loud = [...audio, ...videos].filter((m) => m.autoplay && !m.muted);
  if (loud.length) found('autoplay-media', { count: loud.length });

  const pickers = $$('input[type=date], input[type=range], input[type=datetime-local], input[type=month], input[type=week], [role="slider"], .flatpickr-input, .datepicker, .daterangepicker, .react-datepicker, .ui-datepicker, [class*="datepicker"], .noUi-target, .rc-slider');
  if (pickers.length) found('date-range', { count: pickers.length });

  // Third-party content: iframes from other domains, and known chat and booking widgets.
  const frames = $$('iframe').filter((f) => foreign(f.src || f.getAttribute('data-src') || ''));
  const frameHosts = [...new Set(frames.map((f) => hostOf(f.src || f.getAttribute('data-src'))))];
  if (frames.length) found('embed', { count: frames.length, hosts: frameHosts });
  const WIDGET = /intercom|tawk\.to|crisp\.chat|drift\.com|zendesk|zdassets|livechat|tidio|freshchat|olark|calendly|opentable|resy\.com|sevenrooms|fareharbor|cloudbeds|synxis|siteminder|thebookingbutton|mirai|bookingkit|simplebooking|bookassist|hotelbeds/i;
  const widgetHosts = [...new Set($$('script[src]').map((s) => hostOf(s.src)).filter((h) => h && h !== location.hostname && WIDGET.test(h)))];
  if (frames.length || widgetHosts.length) found('third-party', { count: frames.length + widgetHosts.length, hosts: [...new Set([...frameHosts, ...widgetHosts])] });

  // Cookie banner: a known platform, or any floating element about cookies or privacy that has accept, reject or settings buttons.
  const re = (src) => new RegExp(src, 'i');
  const WORDS = re(patterns.words);
  const ACCEPT = re(patterns.accept);
  const REJECT = re(patterns.reject);
  const CONFIG = re(patterns.config);
  const labelOf = (el) => ((el.tagName === 'INPUT' && el.value) || el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 80);
  const controlsOf = (root) => $$('button, [role="button"], a, input[type=button], input[type=submit], summary', root).filter(visible);
  const BANNERS = [
    ['onetrust', '#onetrust-banner-sdk, #onetrust-consent-sdk'], ['cookiebot', '#CybotCookiebotDialog'], ['complianz', '#cmplz-cookiebanner-container, .cmplz-cookiebanner'],
    ['cookieyes', '.cky-consent-container'], ['cookie-law-info', '#cookie-law-info-bar'], ['iubenda', '#iubenda-cs-banner, .iubenda-cs-container'],
    ['osano', '.osano-cm-window'], ['cookie-notice', '#cookie-notice'], ['cookieconsent', '.cc-window'], ['cookiescript', '#cookiescript_injected'],
    ['termsfeed', '.termsfeed-com---nb'], ['usercentrics', '#usercentrics-root'], ['quantcast', '.qc-cmp2-container'],
  ];
  let banner = null;
  let platform = null;
  for (const [name, selector] of BANNERS) {
    banner = $$(selector).find(visible) ?? null;
    if (banner) { platform = name; break; }
  }
  if (!banner) {
    const candidates = [];
    for (const el of $$('body *').slice(0, 6000)) {
      const style = getComputedStyle(el);
      const floating = style.position === 'fixed' || style.position === 'sticky' || (style.position === 'absolute' && parseInt(style.zIndex, 10) >= 100);
      if (!floating && !el.matches('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]')) continue;
      const text = el.textContent || '';
      if (text.length > 2000 || !WORDS.test(text) || !visible(el)) continue;
      if (controlsOf(el).some((c) => { const l = labelOf(c); return ACCEPT.test(l) || REJECT.test(l) || CONFIG.test(l); })) candidates.push(el);
    }
    // The innermost one: the element that holds the text and the buttons, not a wrapper around it.
    banner = candidates.find((el) => !candidates.some((o) => o !== el && el.contains(o))) ?? null;
    if (banner) platform = 'generic';
  }
  if (banner) {
    banner.setAttribute('data-lhmh-cookie', '1'); // so the scan can test the keyboard on it afterwards
    const r = banner.getBoundingClientRect();
    const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    const coverage = Math.round((w * h * 100) / (innerWidth * innerHeight)) / 100;
    found('cookie-banner', { count: 1, platform, coverage, covers: coverage >= 0.25 });
  }

  const login = $$('input[type=password]').length;
  const captcha = $$('.g-recaptcha, .h-captcha, .cf-turnstile, iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"], [data-sitekey]').length;
  if (login || captcha) found('login-captcha', { count: login + captcha, login, captcha });

  const payFrames = $$('iframe').filter((f) => /stripe|paypal|redsys|adyen|mollie|klarna/i.test(f.src || f.getAttribute('data-src') || ''));
  const payScripts = $$('script[src]').filter((s) => /js\.stripe\.com|paypal\.com\/sdk|redsys|adyen|mollie/i.test(s.src));
  const cardFields = $$('input[autocomplete^="cc-"]');
  if (payFrames.length || payScripts.length || cardFields.length) found('payment', { count: payFrames.length + payScripts.length + cardFields.length });

  // Animations, and whether the CSS we can read reacts to prefers-reduced-motion. Style sheets from other domains cannot be read.
  let keyframes = 0;
  let reducedMotionRule = false;
  let unreadable = 0;
  const walk = (rules) => {
    for (const rule of rules) {
      if (rule.type === 7) keyframes++;
      if (rule.media && /prefers-reduced-motion/.test(rule.media.mediaText)) reducedMotionRule = true;
      if (rule.cssRules) walk(rule.cssRules);
    }
  };
  for (const sheet of document.styleSheets) {
    try { walk(sheet.cssRules); } catch { unreadable++; }
  }
  const running = document.getAnimations ? document.getAnimations().filter((a) => a.playState === 'running').length : 0;
  if (running || keyframes) found('animations', { count: running + keyframes, running, keyframes, reducedMotionRule, unreadableSheets: unreadable });

  // Language selector: alternate languages declared, or a known switcher.
  const langs = new Set($$('a[hreflang], link[rel~="alternate"][hreflang]').map((a) => (a.getAttribute('hreflang') || '').toLowerCase()).filter((l) => l && l !== 'x-default'));
  const switcher = $$('.wpml-ls, .lang-switcher, .language-switcher, .polylang, .pll-switcher, #language-selector, [class*="language-switch" i], [class*="lang-switch" i], [class*="language-selector" i]');
  if (langs.size >= 2 || switcher.length) found('language-switcher', { count: Math.max(langs.size, switcher.length) });

  // Time limit: a meta refresh with a delay, or text about a session about to end. Not reliable: the check also exists without it.
  const refresh = $$('meta[http-equiv="refresh" i]').some((m) => parseFloat(m.content) > 0);
  const text = (document.body?.innerText ?? '').slice(0, 200000);
  const TIME = /(session|sesi[oó]n)[^.\n]{0,40}(expire|expir|caduc|time ?out)|time (remaining|left)|tiempo restante|(held|reserved|reservad[oa]s?)[^.\n]{0,30}\d+ ?(minutes|minutos)/i;
  if (refresh || TIME.test(text)) found('time-limit', { count: 1 });

  // A group of links that works as a menu but is not inside a navigation landmark (own finding, CLAUDE.md 6.6).
  const cssPath = (el) => {
    const parts = [];
    for (let e = el, i = 0; e && e !== document.body && i < 3; e = e.parentElement, i++) {
      const cls = [...e.classList].filter((c) => !/\d{3,}|^[a-z]{1,2}-[0-9a-f]{5,}$/i.test(c)).slice(0, 2).map((c) => `.${CSS.escape(c)}`).join('');
      parts.unshift(e.tagName.toLowerCase() + cls);
    }
    return parts.join(' > ');
  };
  const MENU_NAME = /(^|[\s_-])(menu|nav|navigation)([\s_-]|$)/i;
  const NOT_MENU = /pagination|breadcrumb|page-numbers|tabs?\b|social|share|toc|pager/i;
  const isLinkItem = (child) => {
    if (child.tagName === 'A') return true;
    const a = child.querySelector(':scope > a, :scope > * > a');
    return !!a && child.textContent.trim().length <= a.textContent.trim().length + 5;
  };
  const candidates = $$('ul, ol, div').filter((el) => {
    if (el.closest('nav, [role="navigation"], [role="tablist"], [role="toolbar"]') || !visible(el)) return false;
    const name = `${el.className?.baseVal ?? el.className} ${el.id}`;
    if (NOT_MENU.test(name) || !(el.closest('header, [role="banner"]') || MENU_NAME.test(name))) return false;
    const kids = [...el.children];
    const links = kids.filter(isLinkItem);
    return links.length >= 3 && links.length >= kids.length * 0.8;
  });
  const outer = candidates.filter((el) => !candidates.some((o) => o !== el && o.contains(el)));
  if (outer.length) {
    const skip = $$('a[href^="#"]').slice(0, 5).some((a) => {
      const id = a.getAttribute('href').slice(1);
      return id && document.getElementById(id) && /skip|saltar|salta|ir al|contenido|content|main/i.test(`${a.textContent} ${id}`);
    });
    const landmarks = !!document.querySelector('main, [role="main"], nav, [role="navigation"]');
    out.menuOutsideNav = {
      groups: outer.length, hasSkipLink: skip, hasLandmarks: landmarks,
      nodes: outer.slice(0, 5).map((el) => ({ target: cssPath(el), html: el.outerHTML.slice(0, 250) })),
    };
  }
  return out;
}
