import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatSummary } from '../src/cli/summary.js';

const v = (id, impact, n, help) => ({ id, impact, help, nodes: Array(n).fill({}) });

test('lists failed rules by impact with element counts and help text', () => {
  const out = formatSummary({
    results: [
      {
        viewport: 'mobile',
        violations: [v('color-contrast', 'serious', 3, 'Contrast too low'), v('image-alt', 'critical', 33, 'Images need alt'), v('region', 'moderate', 1, 'Use landmarks')],
        incomplete: [{}, {}],
      },
    ],
  });
  const iImage = out.indexOf('image-alt');
  const iContrast = out.indexOf('color-contrast');
  const iRegion = out.indexOf('region');
  assert.ok(iImage > -1 && iImage < iContrast && iContrast < iRegion);
  assert.match(out, /mobile: 3 rules failed, 2 to review by hand/);
  assert.match(out, /image-alt \(33 elements\): Images need alt/);
  assert.match(out, /region \(1 element\)/);
});

test('reports errors per viewport and always includes the limits notice', () => {
  const out = formatSummary({ results: [{ viewport: 'desktop', error: 'HTTP 404' }] });
  assert.match(out, /desktop: could not be analysed. HTTP 404/);
  assert.match(out, /only part of the accessibility problems/);
  assert.doesNotMatch(out, /score|compliant with|cumple/i);
});
