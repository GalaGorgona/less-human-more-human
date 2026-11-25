// Compares the pages of the sample with each other (criteria 3.2.3, 3.2.4, 3.2.6 and 2.4.5).
// pages: [{ url, nav[], links[{href,text}], help[{kind,where,text}], search, sitemap }]. Pure: no browser.
const MIN_PAGES = 2;
const MAX_ITEMS = 8;

// Items that are on at least half of the pages, in the order they usually come.
function commonOrder(lists) {
  const count = new Map();
  for (const list of lists) for (const item of new Set(list)) count.set(item, (count.get(item) ?? 0) + 1);
  const common = new Set([...count].filter(([, n]) => n >= Math.ceil(lists.length / 2)).map(([item]) => item));
  const first = lists.find((l) => l.filter((i) => common.has(i)).length) ?? [];
  return { common, reference: [...new Set(first.filter((i) => common.has(i)))] };
}

export function analyseConsistency(pages) {
  const usable = pages.filter(Boolean);
  if (usable.length < MIN_PAGES) return { status: 'unable', pages: usable.length };
  const result = { status: 'no-signs', pages: usable.length, order: [], names: [], help: [], search: usable.filter((p) => p.search).map((p) => p.url), sitemap: usable.filter((p) => p.sitemap).map((p) => p.url) };

  // 3.2.3: the common menu items keep their relative order.
  const { common, reference } = commonOrder(usable.map((p) => p.nav));
  for (const p of usable) {
    const mine = [...new Set(p.nav.filter((i) => common.has(i)))];
    const expected = reference.filter((i) => mine.includes(i));
    if (mine.join('\u0000') !== expected.join('\u0000')) result.order.push({ url: p.url, found: mine.slice(0, 12), expected: expected.slice(0, 12) });
  }
  result.order = result.order.slice(0, MAX_ITEMS);

  // 3.2.4: the same destination is called the same everywhere.
  const names = new Map();
  for (const p of usable) {
    for (const l of p.links) {
      const entry = names.get(l.href) ?? new Map();
      (entry.get(l.text) ?? entry.set(l.text, new Set()).get(l.text)).add(p.url);
      names.set(l.href, entry);
    }
  }
  for (const [href, texts] of names) {
    // A destination whose name changes from page to page (not just present on a few pages).
    const labelled = [...texts].map(([text, urls]) => ({ text, pages: urls.size }));
    if (labelled.length > 1 && labelled.reduce((n, l) => n + l.pages, 0) >= MIN_PAGES) result.names.push({ href, names: labelled.sort((a, b) => b.pages - a.pages).slice(0, 4) });
  }
  result.names = result.names.slice(0, MAX_ITEMS);

  // 3.2.6: the help (contact, chat, FAQ) is in the same place; it is not on some pages and missing on others.
  for (const kind of ['contact', 'chat', 'faq']) {
    const where = new Map();
    for (const p of usable) {
      const places = [...new Set(p.help.filter((h) => h.kind === kind).map((h) => h.where))].sort().join('+');
      (where.get(places) ?? where.set(places, []).get(places)).push(p.url);
    }
    if (where.size > 1) result.help.push({ kind, places: [...where].map(([place, urls]) => ({ place: place || 'none', pages: urls.length })) });
  }
  if (result.order.length || result.names.length || result.help.length) result.status = 'signs';
  return result;
}

export const pageConsistency = (page) => {
  const r = page.results.find((x) => !x.error && x.viewport === 'desktop' && x.consistency) ?? page.results.find((x) => !x.error && x.consistency);
  return r ? { url: page.url, ...r.consistency } : null;
};
