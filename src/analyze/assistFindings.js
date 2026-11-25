// Strong, repeated signs from the assisted checks become findings of their own (own rules, prefix "lhmh-"):
// they go through grouping, template detection, impact, effort and "where to start" like any axe rule.
// They are only made when the sign shows up on at least half of the pages walked with the Tab key, so a one-off stays a sign.
export const SKIP_LINK_BROKEN = 'lhmh-skip-link-broken';
export const FOCUS_INVISIBLE = 'lhmh-focus-invisible';
export const FOCUS_OFFSCREEN = 'lhmh-focus-offscreen';
export const ASSIST_RULES = [SKIP_LINK_BROKEN, FOCUS_INVISIBLE, FOCUS_OFFSCREEN];

const MIN_SHARE = 0.5;
const SKIP_OK = new Set(['ok', 'unable']);

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
const tagHtml = (tag, text) => `<${tag || 'a'}>${esc(text)}</${tag || 'a'}>`;

function violation(id, relatedWcag, help, description, nodes) {
  return { id, impact: 'moderate', tags: [], own: true, help, helpUrl: null, description, relatedWcag, nodes: nodes.map((n) => ({ html: n.html, target: [n.target], impact: 'moderate' })) };
}

// { [pageUrl]: [violation] } for the pages whose Tab walk shows a sign that is strong and repeated.
export function assistViolations(data) {
  const walks = Object.values(data.assist?.tab ?? {}).filter((w) => w.status === 'done');
  if (!walks.length) return {};
  const strong = (hits) => hits.length > 0 && hits.length / walks.length >= MIN_SHARE;
  const out = {};
  const add = (url, v) => { (out[url] ??= []).push(v); };

  const brokenSkip = walks.filter((w) => w.skip && !SKIP_OK.has(w.skip.status));
  if (strong(brokenSkip)) {
    for (const w of brokenSkip) {
      const first = w.skip.first;
      add(w.url, violation(SKIP_LINK_BROKEN, ['2.4.1'], 'The skip link does not work', 'The link that should skip to the content leads nowhere.',
        [first ? { target: first.href ? `a[href="${first.href}"]` : 'a', html: `<a href="${esc(first.href ?? '')}">${esc(first.text)}</a>` } : { target: 'body', html: '<body>' }]));
    }
  }
  const invisible = walks.filter((w) => w.invisible?.length);
  if (strong(invisible)) {
    for (const w of invisible) add(w.url, violation(FOCUS_INVISIBLE, ['2.4.7'], 'The keyboard focus is not visible', 'These elements show no visible change when they get the focus.', w.invisible.map((e) => ({ target: e.selector, html: tagHtml(e.tag, e.text) }))));
  }
  const offscreen = walks.filter((w) => w.offscreen?.length);
  if (strong(offscreen)) {
    for (const w of offscreen) add(w.url, violation(FOCUS_OFFSCREEN, ['2.4.7', '2.4.11'], 'The keyboard focus leaves the screen', 'The focus moves to elements that are off screen.', w.offscreen.map((e) => ({ target: e.selector, html: tagHtml(e.tag, e.text) }))));
  }
  return out;
}

// A copy of the scan data with those violations added to the desktop result of each page. The original is not changed.
export function withAssistFindings(data) {
  const extra = assistViolations(data);
  if (!Object.keys(extra).length) return data;
  return {
    ...data,
    pages: data.pages.map((page) => {
      const list = extra[page.url];
      if (!list || !page.results?.length) return page;
      const target = page.results.find((r) => !r.error && r.viewport === 'desktop') ?? page.results.find((r) => !r.error);
      if (!target) return page;
      return { ...page, results: page.results.map((r) => (r === target ? { ...r, violations: [...r.violations, ...list] } : r)) };
    }),
  };
}
