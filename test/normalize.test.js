import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeFindings, wcagFromTags, levelFromTags, countByImpact } from '../src/analyze/normalize.js';

const sample = JSON.parse(readFileSync(new URL('./fixtures/axe-sample.json', import.meta.url), 'utf8'));
const wrap = (results, url = 'https://example.test/') => ({ pages: [{ url, results }] });
const rule = (findings, id) => findings.find((x) => x.rule === id);

test('extracts WCAG criteria and level from axe tags', () => {
  assert.deepEqual(wcagFromTags(['wcag2a', 'wcag143', 'EN-9.1.4.3']), ['1.4.3']);
  assert.deepEqual(wcagFromTags(['wcag2411', 'wcag1410', 'wcag22aa']), ['2.4.11', '1.4.10']);
  assert.equal(levelFromTags(['wcag2a', 'wcag111']), 'A');
  assert.equal(levelFromTags(['wcag21aa', 'wcag143']), 'AA');
  assert.equal(levelFromTags(['wcag22aa', 'wcag258']), 'AA');
});

test('merges a rule that fails in both viewports into one finding', () => {
  const f = normalizeFindings(wrap(sample.results)).find((x) => x.rule === 'image-alt');
  assert.deepEqual(f.viewports, ['mobile', 'desktop']);
  assert.equal(f.inAllViewports, true);
  assert.deepEqual(f.wcag, ['1.1.1']);
  assert.equal(f.level, 'A');
  assert.equal(f.axeImpact, 'critical', 'keeps the most severe impact');
  const bySelector = Object.fromEntries(f.elements.map((e) => [e.selector, e.viewports]));
  assert.deepEqual(bySelector['img:nth-child(1)'], ['mobile', 'desktop']);
  assert.deepEqual(bySelector['img:nth-child(2)'], ['mobile']);
  assert.deepEqual(bySelector['iframe img.c'], ['desktop']);
});

test('marks a rule that fails in one viewport only', () => {
  const findings = normalizeFindings(wrap(sample.results));
  const target = rule(findings, 'target-size');
  const link = rule(findings, 'link-name');
  assert.deepEqual(target.viewports, ['mobile']);
  assert.equal(target.inAllViewports, false);
  assert.deepEqual(link.viewports, ['desktop']);
  assert.deepEqual(link.wcag, ['2.4.4', '4.1.2']);
  assert.equal(findings.length, 3);
});

test('ignores viewports that could not be analysed and counts by impact', () => {
  const data = wrap([{ viewport: 'mobile', error: { code: 'http', status: 500 } }, sample.results[1]]);
  const findings = normalizeFindings(data);
  assert.ok(findings.every((f) => f.inAllViewports));
  assert.deepEqual(countByImpact(normalizeFindings(wrap(sample.results))), { critical: 1, serious: 2 });
});

test('adds related criteria from our own list, separate from the axe ones', () => {
  const data = wrap([{ viewport: 'mobile', error: null, incomplete: [], violations: [
    { id: 'select-name', impact: 'critical', help: 'h', helpUrl: 'u', tags: ['wcag2a', 'wcag412'], nodes: [{ html: '<select>', target: ['select'] }] },
    { id: 'image-alt', impact: 'critical', help: 'h', helpUrl: 'u', tags: ['wcag2a', 'wcag111'], nodes: [{ html: '<img>', target: ['img'] }] },
  ] }]);
  const byId = Object.fromEntries(normalizeFindings(data).map((f) => [f.rule, f]));
  assert.deepEqual(byId['select-name'].wcag, ['4.1.2']);
  assert.deepEqual(byId['select-name'].relatedWcag, ['1.3.1', '3.3.2']);
  assert.deepEqual(byId['image-alt'].relatedWcag, []);
});

test('findings keep the page they come from and are not merged across pages', () => {
  const data = { pages: [{ url: 'https://example.test/a', results: sample.results }, { url: 'https://example.test/b', results: sample.results }] };
  const findings = normalizeFindings(data);
  assert.equal(findings.length, 6);
  assert.deepEqual([...new Set(findings.map((f) => f.page))].sort(), ['https://example.test/a', 'https://example.test/b']);
  assert.ok(findings.every((f) => f.id === `${f.rule}@${f.page}`));
});
