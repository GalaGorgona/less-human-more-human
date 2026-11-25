import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatSummary } from '../src/cli/summary.js';
import { analyse } from '../src/analyze/analyse.js';
import { createT } from '../src/i18n/index.js';

const v = (id, impact, n, help) => ({ id, impact, help, tags: [], nodes: Array(n).fill({ html: '', target: ['x'] }) });
const pageOf = (results, url = 'https://e.test/') => ({ url, type: 'home', reasons: [{ code: 'entered' }], results });
const S = (d, lang) => formatSummary(d, analyse(d), createT(lang));
const data = {
  mode: 'page',
  pages: [pageOf([
    {
      viewport: 'mobile',
      violations: [v('color-contrast', 'serious', 3, 'Contrast too low'), v('image-alt', 'critical', 33, 'Images need alt'), v('region', 'moderate', 1, 'Use landmarks')],
      incomplete: [{}, {}],
    },
  ])],
};

test('lists failed rules by impact with element counts and the findings breakdown', () => {
  const out = S(data, 'en');
  const [a, b, c] = ['image-alt', 'color-contrast', 'region'].map((id) => out.indexOf(id));
  assert.ok(a > -1 && a < b && b < c);
  assert.match(out, /mobile: 3 rules failed, 2 to review by hand/);
  assert.match(out, /image-alt \(33 elements\): Images need alt/);
  assert.match(out, /region \(1 element\)/);
  assert.match(out, /Findings by impact level \(3 in total\):\n  Blocker: 0\n  Serious: 2\n  Moderate: 1\n  Minor: 0/);
  assert.match(out, /Where to start/);
});

test('the same summary in Spanish', () => {
  const out = S(data, 'es');
  assert.match(out, /móvil: fallan 3 reglas, 2 para revisar a mano/);
  assert.match(out, /Hallazgos por nivel de impacto \(3 en total\):\n  Bloqueante: 0\n  Grave: 2\n  Moderado: 1\n  Menor: 0/);
  assert.match(out, /Por dónde empezar/);
});

test('reports errors per viewport and always includes the limits notice', () => {
  const failed = { mode: 'page', pages: [pageOf([{ viewport: 'desktop', error: { code: 'http', status: 404 } }])] };
  const out = S(failed, 'en');
  assert.match(out, /desktop: could not be analysed. The page answered with HTTP 404./);
  assert.match(out, /Findings: none/);
  assert.match(out, /only part of the accessibility problems/);
  assert.doesNotMatch(out, /score|compliant with|cumple/i);
});

test('in Spanish a rule axe does not translate uses our own title', () => {
  const d = { mode: 'page', pages: [pageOf([{ viewport: 'mobile', violations: [v('target-size', 'serious', 2, 'English only'), v('a', 'serious', 1, 'x')], incomplete: [] }])] };
  const out = S(d, 'es');
  assert.match(out, /Botones y enlaces demasiado pequeños para pulsar/);
  assert.doesNotMatch(out, /English only/);
  assert.match(out, /Hallazgos por nivel de impacto \(2 en total\)/);
});

test('several pages: lists each page with why it entered and its findings', () => {
  const one = (url, reasons, violations) => ({ url, type: 'single', reasons, results: [{ viewport: 'desktop', violations, incomplete: [] }] });
  const d = { pages: [
    one('https://e.test/', [{ code: 'entered' }, { code: 'home' }], [v('image-alt', 'critical', 2, 'x')]),
    one('https://e.test/blog/a', [{ code: 'template', detail: 'blog/*' }], []),
    { url: 'https://e.test/old', reasons: [{ code: 'random' }], results: [], skipped: { code: 'redirect-duplicate', target: 'https://e.test/' } },
    one('https://e.test/contacto', [{ code: 'mandatory', detail: 'contact' }], [v('region', 'minor', 1, 'y')]),
  ], mode: 'site', sample: { documents: [{ url: 'https://e.test/a.pdf' }], skipped: [{ code: 'robots' }], warnings: [{ code: 'not-found-soft' }] } };
  const en = S(d, 'en');
  assert.match(en, /Pages analysed \(4\):/);
  assert.match(en, /1\. https:\/\/e\.test\/\n\s+URL you entered; home page\n\s+1 finding\n/);
  assert.match(en, /page type: blog\/\*/);
  assert.match(en, /No findings from the automatic analysis\./);
  assert.match(en, /Not analysed again: it redirects to https:\/\/e\.test\//);
  assert.match(en, /contact page/);
  assert.match(en, /1 linked document found/);
  assert.match(en, /1 page was left out because robots\.txt/);
  assert.match(en, /answered with HTTP 200 instead of 404/);
  assert.match(en, /Findings by impact level \(2 in total\)/);
  const es = S(d, 'es');
  assert.match(es, /Páginas analizadas \(4\):/);
  assert.match(es, /página de contacto/);
});

test('summary.html: only explained rules, "not applicable" counted as to review, toolbars under other observations, client next steps', async () => {
  const { buildSummaryHtml } = await import('../src/report/summary.js');
  const f = (rule) => ({ rule, help: `axe help for ${rule}`, effort: 'content', scope: 'single', pageCount: 1 });
  const analysis = {
    startHere: [f('rule-without-explanation'), f('image-alt'), f('button-name')],
    matrix: { criteria: Array(55).fill({}), counts: { fail: 2, possible: 3, pending: 40, na: 10, pass: 0 }, incomplete: true },
    manual: { checks: Array(42).fill({}) },
    external: { statement: { found: true }, thirdParty: [], documents: [] },
    beyond: { overlays: [{ name: 'Toolbar', kind: 'toolbar', pageCount: 1 }] },
  };
  const data = { url: 'https://e.test/', mode: 'site', scannedAt: '2026-11-25T10:00:00Z', viewports: ['mobile'], pages: [{ url: 'https://e.test/', results: [{ viewport: 'mobile', violations: [] }] }] };
  for (const lang of ['es', 'en']) {
    const html = buildSummaryHtml(data, analysis, createT(lang), { mode: 'preliminary' }).replace(/<style>[\s\S]*?<\/style>/, '');
    assert.doesNotMatch(html, /axe help for|rule-without-explanation/, 'no technical axe title');
    assert.match(html, /<strong data-count="pending">50<\/strong>/, 'pending plus not applicable');
    assert.doesNotMatch(html, />Cumple<|>Meets</);
    assert.doesNotMatch(html, /42 (manual|comprobaciones)/, 'no number of manual checks for the client');
    assert.match(html, /<h2 id="r4b">/, 'other observations');
    assert.ok(html.indexOf('r4b') > html.indexOf('id="r4"'));
  }
  const final = buildSummaryHtml(data, analysis, createT('es'), { mode: 'final', auditor: 'A' });
  assert.match(final, /data-count="na"/, 'the reviewed summary keeps its own not applicable box');
});
