import { test } from 'node:test';
import assert from 'node:assert/strict';
import axe from 'axe-core';
import { normalizeSelector } from '../src/analyze/selectors.js';
import { computeImpact, baseLevel, RULE_IMPACT, LEVELS } from '../src/analyze/impact.js';
import { EFFORT_BY_RULE, effortOf } from '../src/analyze/effort.js';
import { scoreOf, compareForReport, startHere } from '../src/analyze/priority.js';
import { analyse } from '../src/analyze/analyse.js';
import { AXE_TAGS } from '../src/scan/axeConfig.js';

const U = (path) => `https://e.test${path}`;
const v = (id, impact, selectors, { flags, tags } = {}) => ({
  id, impact, help: id, helpUrl: 'u', tags: tags ?? ['wcag2a', 'wcag111'],
  nodes: selectors.map((sel) => ({ html: `<x data-s="${sel}">`, target: [sel], ...(flags && { lhmh: flags }) })),
});
const pageOf = (path, type, violations = []) => ({ url: U(path), type, reasons: [], results: [{ viewport: 'desktop', error: null, violations, incomplete: [] }] });
const site = (pages, { mode = 'site', critical = [] } = {}) => ({ mode, pages, sample: { process: critical.map((p, i) => ({ url: U(p), step: i + 1 })) } });
const find = (analysis, rule, scope) => analysis.findings.filter((f) => f.rule === rule && (!scope || f.scope === scope));

test('selectors: positions, generated ids and hashed classes are removed, the rest is kept', () => {
  assert.equal(normalizeSelector('tr[height="25px"]:nth-child(2) > td[bgcolor="#A9B8BF"] > b'), 'tr[height="25px"] > td[bgcolor="#A9B8BF"] > b');
  assert.equal(normalizeSelector('li:nth-child(1) > a'), normalizeSelector('li:nth-child(5) > a'));
  assert.equal(normalizeSelector('#menu-item-123 > a'), '* > a');
  assert.equal(normalizeSelector('#main > ul.css-1x2y3z li:nth-of-type(3) > a.btn'), '#main > ul li > a.btn');
  assert.equal(normalizeSelector('header .logo > img'), 'header .logo > img');
  assert.equal(normalizeSelector('iframe >>> #app-5f3a9c2e1b li:nth-child(2)'), 'iframe >>> * li');
  assert.equal(normalizeSelector('a[title="a b > c"]:nth-child(1)'), 'a[title="a b > c"]');
  assert.equal(normalizeSelector('head > meta[name="viewport"]'), normalizeSelector('meta[name="viewport"]'), 'axe starts the path at head on some pages');
  assert.equal(normalizeSelector('html > body > main > p'), 'main > p');
  assert.equal(normalizeSelector('body'), 'body', 'a lone body selector is kept');
});

test('effort table covers every axe rule of our tags and nothing else', () => {
  const ids = axe.getRules(AXE_TAGS).map((r) => r.ruleId);
  assert.deepEqual(ids.filter((id) => !EFFORT_BY_RULE[id]), []);
  assert.deepEqual(Object.keys(EFFORT_BY_RULE).filter((id) => !ids.includes(id)), []);
  assert.equal(effortOf('p-as-heading'), 'content');
  assert.equal(effortOf('color-contrast'), 'style');
  assert.equal(effortOf('nested-interactive'), 'interaction');
  assert.equal(effortOf('label'), 'structure');
});

test('impact: axe mapping, the approved exceptions and only real rules in the table', () => {
  assert.deepEqual(['critical', 'serious', 'moderate', 'minor'].map((i) => baseLevel('x', i)), ['blocker', 'serious', 'moderate', 'minor']);
  assert.equal(baseLevel('html-has-lang', 'moderate'), 'serious');
  assert.equal(baseLevel('link-name', 'serious'), 'blocker');
  assert.equal(baseLevel('image-alt', 'critical'), 'serious');
  assert.equal(baseLevel('meta-viewport', 'moderate'), 'serious');
  assert.equal(baseLevel('target-size', 'serious'), 'moderate');
  const ids = axe.getRules(AXE_TAGS).map((r) => r.ruleId);
  assert.deepEqual(Object.keys(RULE_IMPACT).filter((r) => !ids.includes(r) && !r.startsWith('lhmh-')), [], 'only our own checks are not axe rules');
});

test('impact goes up one level at most, with the reasons, and stops at Serious', () => {
  const none = computeImpact('x', 'moderate', {});
  assert.deepEqual([none.level, none.raised, none.reasons], ['moderate', false, []]);
  for (const [facts, reason] of [[{ onCriticalPage: true }, 'critical-page'], [{ inForm: true }, 'form'], [{ inNav: true }, 'main-nav']]) {
    const r = computeImpact('x', 'moderate', facts);
    assert.equal(r.level, 'serious', reason);
    assert.deepEqual(r.reasons, [reason]);
  }
  const many = computeImpact('x', 'moderate', { onCriticalPage: true, inForm: true, inNav: true });
  assert.equal(many.level, 'serious', 'one level even with three reasons');
  assert.equal(many.reasons.length, 3);
  assert.equal(computeImpact('x', 'minor', { inNav: true }).level, 'moderate');
  assert.equal(computeImpact('x', 'serious', { inNav: true }).level, 'serious', 'a raise never makes a Blocker');
  assert.equal(computeImpact('x', 'serious', { inNav: true }).raised, false);
  assert.equal(computeImpact('x', 'critical', { inForm: true }).level, 'blocker', 'a Blocker by its rule stays one');
  assert.equal(computeImpact('x', 'serious', { scope: 'global' }).raised, false, 'the scope is not a reason: it counts in the score');
  assert.deepEqual(LEVELS, ['blocker', 'serious', 'moderate', 'minor']);
});

test('global template: the same component in 80% of the pages is one finding that fixes them all', () => {
  const pages = [1, 2, 3, 4].map((i) => pageOf(`/p${i}`, 'single', [v('image-alt', 'critical', ['header .logo > img'])])).concat(pageOf('/p5', 'single'));
  const a = analyse(site(pages));
  const global = find(a, 'image-alt', 'global');
  assert.equal(global.length, 1);
  assert.equal(global[0].pageCount, 4);
  assert.equal(global[0].totalPages, 5);
  assert.equal(global[0].component, 'header .logo > img');
  assert.equal(global[0].kind, 'template');
  assert.ok(!global[0].impactReasons.includes('template'));
  assert.equal(find(a, 'image-alt').length, 1, 'nothing left over');
});

test('60% of the pages is not a template: it is repeated', () => {
  const pages = [1, 2, 3].map((i) => pageOf(`/p${i}`, 'single', [v('image-alt', 'critical', ['header img'])])).concat(pageOf('/p4', 'single'), pageOf('/p5', 'single'));
  const f = find(analyse(site(pages)), 'image-alt');
  assert.deepEqual(f.map((x) => x.scope), ['repeated']);
  assert.equal(f[0].pageCount, 3);
});

test('template of a page type: 80% of the pages of one type, not of the whole site', () => {
  const blog = [1, 2, 3].map((i) => pageOf(`/blog/p${i}`, 'blog/*', [v('color-contrast', 'serious', ['.post-meta'], { tags: ['wcag2aa', 'wcag143'] })]));
  const others = [1, 2, 3, 4, 5].map((i) => pageOf(`/o${i}`, 'single'));
  const f = find(analyse(site([...blog, ...others])), 'color-contrast');
  assert.deepEqual(f.map((x) => [x.scope, x.type, x.pageCount]), [['type', 'blog/*', 3]]);
});

test('a page type needs at least 3 pages to be a template', () => {
  const blog = [1, 2].map((i) => pageOf(`/blog/p${i}`, 'blog/*', [v('color-contrast', 'serious', ['.post-meta'])]));
  const others = [1, 2, 3].map((i) => pageOf(`/o${i}`, 'single'));
  assert.deepEqual(find(analyse(site([...blog, ...others])), 'color-contrast').map((x) => x.scope), ['repeated']);
  const two = analyse(site([pageOf('/a', 'single', [v('label', 'critical', ['input'])]), pageOf('/b', 'single', [v('label', 'critical', ['input'])])]));
  assert.deepEqual(find(two, 'label').map((x) => x.scope), ['repeated'], 'two pages in total cannot be a template');
});

test('one page is a one-off, and with --page there is no scope at all', () => {
  const a = analyse(site([pageOf('/a', 'single', [v('label', 'critical', ['input'])]), pageOf('/b', 'single'), pageOf('/c', 'single')]));
  assert.deepEqual(find(a, 'label').map((x) => x.scope), ['single']);
  const one = analyse(site([pageOf('/a', 'single', [v('label', 'critical', ['input'])])], { mode: 'page' }));
  assert.deepEqual(find(one, 'label').map((x) => x.scope), [null]);
});

test('the rest of a rule is one finding: 29 images are one finding, the logo is another', () => {
  const imgs = (n, prefix) => Array.from({ length: n }, (_, i) => `main .${prefix}-${i} > img`.replace(/\d+/, (d) => `${d}x`));
  const pages = [1, 2, 3, 4, 5].map((i) => pageOf(`/p${i}`, 'single', [v('image-alt', 'critical', ['header .logo > img', ...(i <= 2 ? imgs(i === 1 ? 14 : 15, 'card') : [])])]));
  const a = analyse(site(pages));
  const kinds = find(a, 'image-alt').map((f) => [f.kind, f.scope]).sort();
  assert.deepEqual(kinds, [['rule', 'repeated'], ['template', 'global']]);
  const rest = find(a, 'image-alt').find((f) => f.kind === 'rule');
  assert.equal(rest.occurrences, 29);
  assert.equal(rest.pageCount, 2);
  assert.equal(rest.examples.length, 5, 'at most five examples');
});

test('elements that differ only by position or generated ids are the same component', () => {
  const pages = [1, 2, 3, 4, 5].map((i) => pageOf(`/p${i}`, 'single', [v('link-name', 'serious', [`#menu-item-${i}0 > li:nth-child(${i}) > a`])]));
  const f = find(analyse(site(pages)), 'link-name');
  assert.equal(f.length, 1);
  assert.equal(f[0].scope, 'global');
});

test('the made-up 404 page counts for the total but not for any page type', () => {
  const blog = [1, 2, 3].map((i) => pageOf(`/blog/p${i}`, 'blog/*', [v('color-contrast', 'serious', ['.x'])]));
  const a = analyse(site([...blog, pageOf('/nada', 'not-found', [v('color-contrast', 'serious', ['.x'])])]));
  assert.deepEqual(find(a, 'color-contrast').map((x) => [x.scope, x.pageCount]), [['global', 4]]);
});

test('raises: critical path page, form and main navigation flags', () => {
  const pages = [pageOf('/pago', 'single', [v('label', 'serious', ['input#a'], { flags: { inForm: true, inNav: false } }), v('color-contrast', 'moderate', ['p'])]), pageOf('/otra', 'single', [v('list', 'moderate', ['ul'], { flags: { inForm: false, inNav: true } })]), pageOf('/z', 'single')];
  const a = analyse(site(pages, { critical: ['/pago'] }));
  const byRule = Object.fromEntries(a.findings.map((f) => [f.rule, f]));
  assert.deepEqual([byRule.label.impact, byRule.label.impactReasons], ['serious', []], 'serious by axe: raises stop at Serious');
  assert.deepEqual([byRule['color-contrast'].impact, byRule['color-contrast'].impactReasons], ['serious', ['critical-page']]);
  assert.deepEqual([byRule.list.impact, byRule.list.impactReasons], ['serious', ['main-nav']]);
  assert.equal(byRule.list.baseImpact, 'moderate');
});

test('score = impact weight x scope factor / effort cost', () => {
  assert.equal(scoreOf('serious', 'global', 'structure'), 4, 'meta-viewport on every page');
  assert.equal(scoreOf('blocker', 'single', 'content'), 8);
  assert.equal(scoreOf('blocker', 'single', 'interaction'), 1.6);
  assert.equal(scoreOf('minor', 'repeated', 'content'), 1.5);
  assert.equal(scoreOf('moderate', 'type', 'style'), 2);
});

test('report order: blockers, serious, then moderate and minor; templates and cheap fixes first', () => {
  const f = (id, impact, scope, effort, pageCount = 1) => ({ id, impact, scope, effort, pageCount });
  const list = [
    f('minor-global', 'minor', 'global', 'content', 9), f('mod-single', 'moderate', 'single', 'content'), f('ser-single-cheap', 'serious', 'single', 'content'),
    f('blo-single-costly', 'blocker', 'single', 'interaction'), f('blo-type', 'blocker', 'type', 'structure', 3), f('blo-global', 'blocker', 'global', 'interaction', 9),
    f('blo-single-cheap', 'blocker', 'single', 'content'), f('ser-global', 'serious', 'global', 'structure', 9),
  ];
  assert.deepEqual([...list].sort(compareForReport).map((x) => x.id), [
    'blo-global', 'blo-type', 'blo-single-cheap', 'blo-single-costly', 'ser-global', 'ser-single-cheap', 'mod-single', 'minor-global',
  ]);
});

test('"where to start": five findings with the best score; a cheap site-wide template gets in', () => {
  const pages = Array.from({ length: 10 }, (_, i) => pageOf(`/p${i}`, 'single', [
    v('meta-viewport', 'moderate', ['meta[name="viewport"]'], { tags: ['wcag2aa', 'wcag144'] }),
    ...(i === 0 ? [v('link-name', 'serious', ['a.x']), v('label', 'critical', ['input.a']), v('select-name', 'critical', ['select.b']), v('aria-roles', 'minor', ['div.c']), v('nested-interactive', 'serious', ['div.d']), v('list', 'minor', ['ul.e'])] : []),
  ]));
  const a = analyse(site(pages));
  assert.equal(a.startHere.length, 5);
  const top = a.startHere;
  assert.ok(top.some((f) => f.rule === 'meta-viewport' && f.scope === 'global'), 'meta-viewport is a template: 4 x 3 / 3');
  assert.deepEqual(top.map((f) => f.score), [...top.map((f) => f.score)].sort((x, y) => y - x));
  const mv = top.find((f) => f.rule === 'meta-viewport');
  assert.deepEqual([mv.baseImpact, mv.impact, mv.score], ['serious', 'serious', 4], 'no raise for a template: 4 x 3 / 3');
  assert.equal(a.summary.findings, a.findings.length);
  assert.equal(a.summary.byLevel.blocker + a.summary.byLevel.serious + a.summary.byLevel.moderate + a.summary.byLevel.minor, a.findings.length);
});

test('elements in the main navigation or in a form are a finding of their own', () => {
  const nav = { inForm: false, inNav: true };
  const form = { inForm: true, inNav: false };
  const pages = [
    pageOf('/a', 'single', [v('color-contrast', 'serious', ['main p.a', 'main p.b'], { tags: ['wcag2aa', 'wcag143'] }), v('color-contrast', 'serious', ['header a.menu'], { flags: nav, tags: ['wcag2aa', 'wcag143'] })]),
    pageOf('/b', 'single', [v('color-contrast', 'serious', ['main p.c'], { tags: ['wcag2aa', 'wcag143'] }), v('color-contrast', 'serious', ['form label.x'], { flags: form, tags: ['wcag2aa', 'wcag143'] })]),
    pageOf('/c', 'single'), pageOf('/d', 'single'), pageOf('/e', 'single'),
  ];
  const f = analyse(site(pages)).findings.filter((x) => x.rule === 'color-contrast');
  const by = Object.fromEntries(f.map((x) => [x.context ?? 'content', x]));
  assert.deepEqual(Object.keys(by).sort(), ['content', 'form', 'nav']);
  assert.deepEqual([by.content.impact, by.content.occurrences, by.content.pageCount, by.content.impactReasons], ['serious', 3, 2, []], 'content keeps Serious');
  assert.deepEqual([by.nav.impact, by.nav.impactReasons, by.nav.occurrences], ['serious', [], 1]);
  assert.deepEqual([by.form.impact, by.form.impactReasons], ['serious', []], 'serious by axe: the raise stops at Serious');
  assert.ok(by.nav.id.endsWith(':rest:nav') && by.form.id.endsWith(':rest:form'));
});

test('a Content rule that is a template becomes Structure; elsewhere it stays Content', () => {
  const pages = Array.from({ length: 5 }, (_, i) => pageOf(`/p${i}`, 'single', [v('link-name', 'serious', ['footer a.s']), ...(i < 2 ? [v('link-name', 'serious', [`main a.c${i}`])] : [])]));
  const f = analyse(site(pages)).findings.filter((x) => x.rule === 'link-name');
  const tpl = f.find((x) => x.kind === 'template'), rest = f.find((x) => x.kind === 'rule');
  assert.deepEqual([tpl.effort, tpl.effortFromTemplate, tpl.score], ['structure', true, (8 * 3) / 3]);
  assert.deepEqual([rest.effort, rest.effortFromTemplate], ['content', undefined]);
});

test('"where to start" joins findings of the same rule and the same template; the full list keeps them apart', () => {
  const link = (cls) => v('link-name', 'serious', [`nav-pager a.${cls}`]);
  const pages = Array.from({ length: 4 }, (_, i) => pageOf(`/w/${i}`, 'w/*', [link('prev'), link('next')]));
  const a = analyse(site(pages));
  assert.equal(a.findings.filter((f) => f.rule === 'link-name').length, 2);
  const entries = a.startHere.filter((e) => e.rule === 'link-name');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].ids.length, 2);
  assert.deepEqual([entries[0].pageCount, entries[0].occurrences, entries[0].components.length], [4, 8, 2]);
});
