// What a page links to or loads that we detect but do not audit (CLAUDE.md, 7.10):
// third-party iframes and scripts, linked documents and the accessibility statement.
import { urlKey } from '../sample/urls.js';

export const DOCUMENT_PATTERN = '\\.(pdf|docx?|xlsx?|pptx?|odt|ods|odp|rtf|epub)(?:$|[?#])';
// Words of an accessibility link (es, en, ca, it, fr, de) and of the toolbar widgets that only mention accessibility.
export const STATEMENT_PATTERN = 'accesibilidad|accessibility|accessibilitat|accessibilit[àa]|accessibilit[ée]|barrierefreiheit';
export const TOOLBAR_PATTERN = 'herramientas|toolbar|tools|eines|strumenti|outils|werkzeuge|widget|overlay|abrir|open |cerrar|close';

// Runs in the page. Returns what is loaded from other places and the links worth recording.
export function probeExternal(patterns) {
  const doc = new RegExp(patterns.document, 'i');
  const statement = new RegExp(patterns.statement, 'i');
  const toolbar = new RegExp(patterns.toolbar, 'i');
  const abs = (v) => { try { return new URL(v, location.href).href; } catch { return null; } };
  const frames = [...document.querySelectorAll('iframe')]
    .map((f) => ({ src: abs(f.getAttribute('src') || f.getAttribute('data-src') || ''), title: f.getAttribute('title') || '' }))
    .filter((f) => f.src && /^https?:/.test(f.src));
  const scripts = [...document.querySelectorAll('script[src]')].map((s) => abs(s.getAttribute('src'))).filter((s) => s && /^https?:/.test(s));
  const links = [...document.querySelectorAll('a[href]')];
  const documents = links.map((a) => ({ url: abs(a.getAttribute('href')), text: (a.textContent || a.getAttribute('aria-label') || '').trim().slice(0, 80) }))
    .filter((l) => l.url && doc.test(l.url));
  const statementLinks = links.map((a) => ({ href: a.getAttribute('href') || '', url: abs(a.getAttribute('href')), text: (a.textContent || a.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 100) }))
    .filter((l) => l.url && /^https?:/.test(l.url) && !l.href.startsWith('#') && (statement.test(l.text) || statement.test(new URL(l.url).pathname)) && !toolbar.test(l.text))
    .map(({ url, text }) => ({ url, text }));
  // Accessibility toolbar plugins have no known domain: look for their elements.
  const toolbarSelector = '[id*="a11y-toolbar" i], [class*="a11y-toolbar" i], [id*="accessibility-toolbar" i], [class*="accessibility-toolbar" i], [id*="accessibility-widget" i], [class*="accessibility-widget" i], [id*="accessibility-menu" i], [class*="accessibility-menu" i]';
  const toolbars = [...document.querySelectorAll(toolbarSelector)].slice(0, 3).map((e) => (e.id ? `#${e.id}` : `.${[...e.classList][0]}`));
  return { frames, scripts, documents, statementLinks, toolbars };
}

export const externalPatterns = { document: DOCUMENT_PATTERN, statement: STATEMENT_PATTERN, toolbar: TOOLBAR_PATTERN };

// Does the statement page offer a way to report problems? Contact data or a form.
export function hasContactWay(html) {
  return /mailto:|tel:|<form[\s>]/i.test(html) || /contacto|contact|escr[ií]benos|write to us|reclamaci|complaint|queixa|segnalazion/i.test(html.replace(/<[^>]+>/g, ' '));
}

const FETCH_TIMEOUT_MS = 8000;

// The accessibility statement of the site: from the links found on the pages (or the sample) and whether it has a contact way.
// fetchPage(url) returns the HTML or throws; it is a parameter so that tests do not need the network.
export async function findStatement({ pages, sample, fetchPage = defaultFetch }) {
  const counts = new Map();
  for (const page of pages) {
    for (const r of page.results ?? []) {
      for (const l of r.external?.statementLinks ?? []) {
        const key = urlKey(l.url);
        const entry = counts.get(key) ?? { url: l.url, text: l.text, foundOn: new Set() };
        entry.foundOn.add(page.url);
        counts.set(key, entry);
      }
    }
  }
  const best = [...counts.values()].sort((a, b) => b.foundOn.size - a.foundOn.size)[0];
  const inSample = sample.pages.find((p) => p.reasons?.some((r) => r.code === 'mandatory' && r.detail === 'accessibility'));
  const missingFromSample = (sample.warnings ?? []).some((w) => w.code === 'mandatory-missing' && w.detail === 'accessibility');
  const target = best?.url ?? inSample?.url ?? null;
  const out = { found: !!target, url: target, text: best?.text ?? null, foundOn: best ? [...best.foundOn].slice(0, 5) : [], inSample: !!inSample, missingFromSample, contact: null };
  if (target) {
    try {
      out.contact = hasContactWay(await fetchPage(target));
    } catch {
      out.contact = null; // could not read it: unknown
    }
  }
  return out;
}

async function defaultFetch(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { accept: 'text/html' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}
