// Page weight over the whole sample, with concrete recommendations (CLAUDE.md, section 9).
// Information only: no grade and no estimated savings.
const analysedPages = (data) => data.pages.filter((p) => !p.skipped && p.results.some((r) => !r.error));
export const HEAVY_SCRIPT_BYTES = 200 * 1024; // third-party scripts on one page above this are worth a look
const MAX_EXAMPLES = 5;

export function weightSummary(data) {
  const pages = [];
  const legacy = new Map();
  const oversized = new Map();
  const shown = new Map(); // image url -> viewports where it is shown, and where it is oversized there
  const heavy = new Map();
  const byViewport = {};
  const thirdPartyTotals = new Map();

  for (const page of analysedPages(data)) {
    for (const r of page.results) {
      if (r.error || !r.weight) continue;
      const w = r.weight;
      const { images, ...rest } = w;
      pages.push({ url: page.url, viewport: r.viewport, ...rest });
      (byViewport[r.viewport] ??= []).push({ url: page.url, bytes: w.totalBytes });
      for (const img of images) {
        if (img.legacyFormat && !legacy.has(img.url)) legacy.set(img.url, { url: img.url, bytes: img.bytes, contentType: img.contentType, page: page.url });
        // Oversized only if it is so in every viewport where it is shown (each compared with its own pixel density).
        const seen = shown.get(img.url) ?? { views: new Set(), over: new Set(), info: null };
        seen.views.add(r.viewport);
        if (img.oversized) { seen.over.add(r.viewport); seen.info ??= { url: img.url, bytes: img.bytes, naturalWidth: img.naturalWidth, shownWidth: img.shownWidth, page: page.url }; }
        shown.set(img.url, seen);
      }
      for (const t of w.thirdParty) {
        const total = thirdPartyTotals.get(t.domain) ?? { domain: t.domain, bytes: 0, requests: 0, pages: new Set() };
        total.bytes += t.bytes;
        total.requests += t.requests;
        total.pages.add(page.url);
        thirdPartyTotals.set(t.domain, total);
        if (t.scriptBytes >= HEAVY_SCRIPT_BYTES) {
          const h = heavy.get(t.domain) ?? { domain: t.domain, maxScriptBytes: 0, pages: new Set() };
          h.maxScriptBytes = Math.max(h.maxScriptBytes, t.scriptBytes);
          h.pages.add(page.url);
          heavy.set(t.domain, h);
        }
      }
    }
  }

  for (const s of shown.values()) if (s.over.size && s.over.size === s.views.size) oversized.set(s.info.url, s.info);

  const summary = {};
  for (const [viewport, list] of Object.entries(byViewport)) {
    const max = list.reduce((a, b) => (b.bytes > a.bytes ? b : a));
    summary[viewport] = { pages: list.length, averageBytes: Math.round(list.reduce((n, x) => n + x.bytes, 0) / list.length), max };
  }
  const sorted = (map) => [...map.values()].sort((a, b) => b.bytes - a.bytes);
  return {
    pages,
    summary,
    thirdParty: [...thirdPartyTotals.values()].map((t) => ({ ...t, pages: t.pages.size })).sort((a, b) => b.bytes - a.bytes),
    recommendations: {
      legacyImages: { count: legacy.size, examples: sorted(legacy).slice(0, MAX_EXAMPLES) },
      oversizedImages: { count: oversized.size, examples: sorted(oversized).slice(0, MAX_EXAMPLES) },
      heavyThirdPartyScripts: [...heavy.values()].map((h) => ({ domain: h.domain, maxScriptBytes: h.maxScriptBytes, pages: h.pages.size })).sort((a, b) => b.maxScriptBytes - a.maxScriptBytes),
    },
  };
}
