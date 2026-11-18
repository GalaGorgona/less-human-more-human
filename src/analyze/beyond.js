// Recommendations beyond WCAG (CLAUDE.md, 7.8) that the tool can detect on its own.
import { thirdPartyContent } from './external.js';

const MAX_PAGES_LISTED = 10;

// Accessibility overlays (UserWay, accessiBe, AudioEye, EqualWeb) and accessibility toolbar plugins.
export function accessibilityOverlays(data) {
  const found = new Map();
  const add = (name, kind, pages, detail = null) => {
    const e = found.get(name) ?? { name, kind, pages: new Set(), detail };
    pages.forEach((p) => e.pages.add(p));
    found.set(name, e);
  };
  for (const t of thirdPartyContent(data)) if (t.kind === 'overlay') add(t.name, 'overlay', t.pages);
  for (const page of data.pages.filter((p) => !p.skipped)) {
    for (const r of page.results) for (const sel of r.external?.toolbars ?? []) add('toolbar', 'toolbar', [page.url], sel);
  }
  return [...found.values()].map((e) => ({ name: e.name, kind: e.kind, detail: e.detail, pages: [...e.pages].sort().slice(0, MAX_PAGES_LISTED), pageCount: e.pages.size }));
}

export function beyondWcag(data) {
  return { overlays: accessibilityOverlays(data) };
}
