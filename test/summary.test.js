import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatSummary } from '../src/cli/summary.js';
import { normalizeFindings } from '../src/analyze/normalize.js';
import { createT } from '../src/i18n/index.js';

const v = (id, impact, n, help) => ({ id, impact, help, tags: [], nodes: Array(n).fill({ html: '', target: ['x'] }) });
const pageOf = (results, url = 'https://e.test/') => ({ url, reasons: [{ code: 'entered' }], results });
const data = {
  pages: [pageOf([
    {
      viewport: 'mobile',
      violations: [v('color-contrast', 'serious', 3, 'Contrast too low'), v('image-alt', 'critical', 33, 'Images need alt'), v('region', 'moderate', 1, 'Use landmarks')],
      incomplete: [{}, {}],
    },
  ])],
};

test('lists failed rules by impact with element counts and the findings breakdown', () => {
  const out = formatSummary(data, normalizeFindings(data), createT('en'));
  const [a, b, c] = ['image-alt', 'color-contrast', 'region'].map((id) => out.indexOf(id));
  assert.ok(a > -1 && a < b && b < c);
  assert.match(out, /mobile: 3 rules failed, 2 to review by hand/);
  assert.match(out, /image-alt \(33 elements\): Images need alt/);
  assert.match(out, /region \(1 element\)/);
  assert.match(out, /Findings: 3 \(1 critical, 1 serious, 1 moderate\)/);
});

test('the same summary in Spanish', () => {
  const out = formatSummary(data, normalizeFindings(data), createT('es'));
  assert.match(out, /móvil: fallan 3 reglas, 2 para revisar a mano/);
  assert.match(out, /Hallazgos: 3 \(1 crítico, 1 serio, 1 moderado\)/);
});

test('reports errors per viewport and always includes the limits notice', () => {
  const failed = { pages: [pageOf([{ viewport: 'desktop', error: { code: 'http', status: 404 } }])] };
  const out = formatSummary(failed, [], createT('en'));
  assert.match(out, /desktop: could not be analysed. The page answered with HTTP 404./);
  assert.match(out, /Findings: none/);
  assert.match(out, /only part of the accessibility problems/);
  assert.doesNotMatch(out, /score|compliant with|cumple/i);
});

test('in Spanish a rule axe does not translate uses our own title, and impacts are pluralised', () => {
  const d = { pages: [pageOf([{ viewport: 'mobile', violations: [v('target-size', 'serious', 2, 'English only'), v('a', 'serious', 1, 'x')], incomplete: [] }])] };
  const out = formatSummary(d, normalizeFindings(d), createT('es'));
  assert.match(out, /Botones y enlaces demasiado pequeños para pulsar/);
  assert.doesNotMatch(out, /English only/);
  assert.match(out, /Hallazgos: 2 \(2 serios\)/);
});

test('several pages: lists each page with why it entered and its findings', () => {
  const one = (url, reasons, violations) => ({ url, reasons, results: [{ viewport: 'desktop', violations, incomplete: [] }] });
  const d = { pages: [
    one('https://e.test/', [{ code: 'entered' }, { code: 'home' }], [v('image-alt', 'critical', 2, 'x')]),
    one('https://e.test/blog/a', [{ code: 'template', detail: 'blog/*' }], []),
    { url: 'https://e.test/old', reasons: [{ code: 'random' }], results: [], skipped: { code: 'redirect-duplicate', target: 'https://e.test/' } },
    one('https://e.test/contacto', [{ code: 'mandatory', detail: 'contact' }], [v('region', 'minor', 1, 'y')]),
  ], sample: { documents: [{ url: 'https://e.test/a.pdf' }], skipped: [{ code: 'robots' }], warnings: [{ code: 'not-found-soft' }] } };
  const en = formatSummary(d, normalizeFindings(d), createT('en'));
  assert.match(en, /Pages analysed \(4\):/);
  assert.match(en, /1\. https:\/\/e\.test\/\n\s+URL you entered; home page\n\s+1 finding \(1 critical\)/);
  assert.match(en, /page type: blog\/\*/);
  assert.match(en, /No findings from the automatic analysis\./);
  assert.match(en, /Not analysed again: it redirects to https:\/\/e\.test\//);
  assert.match(en, /contact page/);
  assert.match(en, /1 linked document found/);
  assert.match(en, /1 page was left out because robots\.txt/);
  assert.match(en, /answered with HTTP 200 instead of 404/);
  assert.match(en, /Findings: 2 \(1 critical, 1 minor\)/);
  const es = formatSummary(d, normalizeFindings(d), createT('es'));
  assert.match(es, /Páginas analizadas \(4\):/);
  assert.match(es, /página de contacto/);
});
