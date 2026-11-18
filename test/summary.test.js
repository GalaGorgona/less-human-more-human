import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatSummary } from '../src/cli/summary.js';
import { normalizeFindings } from '../src/analyze/normalize.js';
import { createT } from '../src/i18n/index.js';

const v = (id, impact, n, help) => ({ id, impact, help, tags: [], nodes: Array(n).fill({ html: '', target: ['x'] }) });
const data = {
  results: [
    {
      viewport: 'mobile',
      violations: [v('color-contrast', 'serious', 3, 'Contrast too low'), v('image-alt', 'critical', 33, 'Images need alt'), v('region', 'moderate', 1, 'Use landmarks')],
      incomplete: [{}, {}],
    },
  ],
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
  const failed = { results: [{ viewport: 'desktop', error: { code: 'http', status: 404 } }] };
  const out = formatSummary(failed, [], createT('en'));
  assert.match(out, /desktop: could not be analysed. The page answered with HTTP 404./);
  assert.match(out, /Findings: none/);
  assert.match(out, /only part of the accessibility problems/);
  assert.doesNotMatch(out, /score|compliant with|cumple/i);
});

test('in Spanish a rule axe does not translate uses our own title, and impacts are pluralised', () => {
  const d = { results: [{ viewport: 'mobile', violations: [v('target-size', 'serious', 2, 'English only'), v('a', 'serious', 1, 'x')], incomplete: [] }] };
  const out = formatSummary(d, normalizeFindings(d), createT('es'));
  assert.match(out, /Botones y enlaces demasiado pequeños para pulsar/);
  assert.doesNotMatch(out, /English only/);
  assert.match(out, /Hallazgos: 2 \(2 serios\)/);
});
