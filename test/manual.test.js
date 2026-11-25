import { test } from 'node:test';
import assert from 'node:assert/strict';
import axe from 'axe-core';
import { CRITERIA, CRITERIA_A, CRITERIA_AA } from '../src/wcag/criteria.js';
import { CHECKS, GROUPS } from '../src/manual/checks.js';
import { buildManual, pageSets, reviewChecks, componentsSummary, cookieBannerSummary } from '../src/manual/generate.js';
import { AXE_TAGS } from '../src/scan/axeConfig.js';
import { dictionary } from '../src/i18n/index.js';

const en = dictionary('en');
const es = dictionary('es');

test('WCAG 2.2 A and AA have 55 criteria (31 A and 24 AA), without duplicates', () => {
  assert.equal(CRITERIA_A.length, 31);
  assert.equal(CRITERIA_AA.length, 24);
  assert.equal(new Set(CRITERIA).size, 55);
});

test('coverage: every A and AA criterion is covered by an axe rule or by at least one manual check', () => {
  const byAxe = new Set();
  for (const rule of axe.getRules(AXE_TAGS)) {
    for (const tag of rule.tags) {
      const m = /^wcag(\d)(\d)(\d{1,2})$/.exec(tag);
      if (m) byAxe.add(m.slice(1).join('.'));
    }
  }
  const byManual = new Set(CHECKS.flatMap((c) => c.wcag));
  const uncovered = CRITERIA.filter((c) => !byAxe.has(c) && !byManual.has(c));
  assert.deepEqual(uncovered, [], `criteria without any check: ${uncovered}`);
  const unknown = [...byManual].filter((c) => !CRITERIA.includes(c));
  assert.deepEqual(unknown, [], 'a check points at a criterion that is not A or AA of WCAG 2.2');
});

test('every criterion that axe does not detect has a manual check that is not only "check if it exists"', () => {
  const byAxe = new Set();
  for (const rule of axe.getRules(AXE_TAGS)) for (const tag of rule.tags) { const m = /^wcag(\d)(\d)(\d{1,2})$/.exec(tag); if (m) byAxe.add(m.slice(1).join('.')); }
  const fixed = new Set(CHECKS.filter((c) => c.when === 'always').flatMap((c) => c.wcag));
  const component = new Set(CHECKS.filter((c) => c.when !== 'always' && c.when !== 'exists').flatMap((c) => c.wcag));
  const onlyIfExists = CRITERIA.filter((c) => !byAxe.has(c) && !fixed.has(c) && !component.has(c));
  assert.deepEqual(onlyIfExists, ['2.1.4', '2.5.4', '1.2.4'], 'only these three are left to "check if it exists"');
});

test('the catalogue is consistent: texts in both languages, steps, groups and unique ids', () => {
  const ids = CHECKS.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const c of CHECKS) {
    assert.ok(GROUPS.includes(c.group), `${c.id}: group`);
    assert.ok(c.wcag.length, `${c.id}: criteria`);
    assert.ok(['keyboard', 'main', 'process', 'sample', 'detected'].includes(c.pages), `${c.id}: pages`);
    for (const part of ['name', 'do', 'expect', 'steps']) {
      assert.ok(en[`manual.${c.id}.${part}`], `en manual.${c.id}.${part}`);
      assert.ok(es[`manual.${c.id}.${part}`], `es manual.${c.id}.${part}`);
    }
  }
  for (const g of GROUPS) assert.ok(en[`manual.group.${g}`] && es[`manual.group.${g}`], `group ${g}`);
});

// A small scanned site: results with components and incomplete axe items.
const U = (p) => `https://e.test${p}`;
const pg = (path, type, reasons, components = {}, incomplete = []) => ({
  url: U(path), type, reasons: reasons.map((code) => ({ code })),
  results: [{ viewport: 'desktop', error: null, violations: [], incomplete, components }, { viewport: 'mobile', error: null, violations: [], incomplete, components }],
});
const data = (pages, sample = {}) => ({ mode: 'site', url: U('/'), pages, sample: { process: [], languages: [], ...sample } });
const by = (manual, id) => manual.checks.find((c) => c.id === id);

test('without any component: the fixed checks, and the quick "check if it exists" group', () => {
  const m = buildManual(data([pg('/', 'home', ['home', 'entered']), pg('/a', 'single', [])]));
  const fixed = CHECKS.filter((c) => c.when === 'always');
  assert.equal(m.checks.filter((c) => ['keyboard', 'zoom', 'content', 'screenreader', 'mobile', 'display', 'consistency', 'more'].includes(c.group)).length, fixed.length);
  assert.deepEqual(m.checks.filter((c) => c.group === 'exists').map((c) => c.id).sort(), ['cookie-banner', 'language-parts', 'live-captions', 'motion-actuation', 'process-review', 'shortcuts', 'time-limit']);
  assert.equal(m.checks.filter((c) => c.group === 'component').length, 0);
  assert.deepEqual(by(m, 'time-limit').reason, { code: 'exists' });
  assert.ok(m.checks.every((c) => !('minutes' in c)), 'no time estimates');
  assert.ok(!('totalMinutes' in m));
});

test('a detected component adds its checks, with the pages where it was found', () => {
  const m = buildManual(data([
    pg('/', 'home', ['home', 'entered']),
    pg('/contacto', 'single', [], { form: { count: 1 }, embed: { count: 1, hosts: ['maps.google.com'] } }),
    pg('/reserva', 'single', [], { form: { count: 2 }, video: { count: 1 } }),
  ]));
  assert.deepEqual(by(m, 'form-errors').pages, [U('/contacto'), U('/reserva')]);
  assert.deepEqual(by(m, 'form-errors').reason, { code: 'detected', count: 2 });
  assert.equal(by(m, 'form-errors').group, 'component');
  assert.ok(by(m, 'form-on-input'));
  assert.deepEqual(by(m, 'embed-focus').detail, { hosts: ['maps.google.com'] });
  assert.deepEqual(['video-captions', 'video-alternative', 'video-controls'].map((id) => !!by(m, id)), [true, true, true]);
  assert.equal(by(m, 'modal-focus'), undefined, 'no modal found: no modal check');
  assert.equal(by(m, 'carousel'), undefined);
});

test('background video has its own check (2.2.2), apart from normal video', () => {
  const m = buildManual(data([pg('/', 'home', ['home'], { 'video-background': { count: 1 } })]));
  assert.ok(by(m, 'video-background'));
  assert.deepEqual(by(m, 'video-background').wcag, ['2.2.2']);
  assert.equal(by(m, 'video-captions'), undefined);
});

test('time limit and process: with a signal they become full checks, without it they stay in "check if it exists"', () => {
  const without = buildManual(data([pg('/', 'home', ['home'])]));
  const withSignal = buildManual(data([pg('/', 'home', ['home'], { 'time-limit': { count: 1 } }), pg('/pago', 'single', ['critical'], { payment: { count: 1 } })], { process: [{ url: U('/pago'), step: 1 }] }));
  assert.equal(by(without, 'time-limit').group, 'exists');
  assert.equal(by(withSignal, 'time-limit').group, 'component');
  assert.equal(by(withSignal, 'process-review').group, 'component');
  assert.deepEqual(by(withSignal, 'process-review').pages, [U('/pago')]);
  const onlyCritical = buildManual(data([pg('/', 'home', ['home']), pg('/reserva', 'single', ['critical'])], { process: [{ url: U('/reserva'), step: 1 }] }));
  assert.equal(by(onlyCritical, 'process-review').group, 'component', 'a --critical path alone is a signal');
});

test('shortcuts are always in "check if it exists", even with other signals', () => {
  const m = buildManual(data([pg('/', 'home', ['home'], { form: { count: 1 }, 'time-limit': { count: 1 } })]));
  assert.equal(by(m, 'shortcuts').group, 'exists');
});

test('other languages: multilingual sites or a language selector, not just a lang attribute', () => {
  const none = buildManual(data([pg('/', 'home', ['home'])]));
  const langs = buildManual(data([pg('/', 'home', ['home'])], { languages: ['en'] }));
  const selector = buildManual(data([pg('/', 'home', ['home'], { 'language-switcher': { count: 1 } })]));
  assert.equal(by(none, 'language-parts').group, 'exists'); // mixed content is common without a selector
  assert.deepEqual(by(langs, 'language-parts').reason, { code: 'multilingual' });
  assert.ok(by(selector, 'language-parts'));
});

test('keyboard checks cover the home page, the critical path and one page per page type', () => {
  const d = data([
    pg('/', 'home', ['home', 'entered']), pg('/pago', 'single', ['critical']), pg('/blog/a', 'blog/*', ['template']), pg('/blog/b', 'blog/*', ['template-extra']),
    pg('/rooms/x', 'rooms/*', ['template']), pg('/nope', 'not-found', ['not-found']), pg('/contact', 'single', ['mandatory']),
  ], { process: [{ url: U('/pago'), step: 1 }] });
  const sets = pageSets(d);
  assert.deepEqual(sets.main, [U('/'), U('/pago')]);
  assert.deepEqual(sets.keyboard, [U('/'), U('/pago'), U('/blog/a'), U('/rooms/x')], 'one page of each type; not the 404; "single" is already covered by /pago');
  assert.deepEqual(sets.process, [U('/pago')]);
  const m = buildManual(d);
  assert.deepEqual(by(m, 'kb-tab-walk').pages, sets.keyboard);
  assert.deepEqual(by(m, 'screen-reader-nvda').pages, [U('/pago')]);
  assert.deepEqual(by(m, 'alt-quality').pages, [], 'an empty list means any page of the sample');
});

test('without a critical path, the process checks use the home page', () => {
  const m = buildManual(data([pg('/', 'home', ['home', 'entered']), pg('/a', 'single', [])]));
  assert.deepEqual(by(m, 'screen-reader-nvda').pages, [U('/')]);
});

test('axe "incomplete" results become checks with the elements to review, without repeating the viewports', () => {
  const nodes = (n) => Array.from({ length: n }, (_, i) => ({ html: `<p>${i}</p>`, target: [`p.c${i}`] }));
  const inc = [{ id: 'color-contrast', help: 'Contrast', tags: ['wcag2aa', 'wcag143'], nodes: nodes(7) }, { id: 'aria-valid-attr-value', help: 'Values', tags: ['wcag2a', 'wcag412'], nodes: nodes(1) }];
  const d = data([pg('/', 'home', ['home'], {}, inc), pg('/a', 'single', [], {}, [inc[0]])]);
  const review = reviewChecks(d);
  assert.deepEqual(review.map((r) => [r.id, r.occurrences, r.pages.length, r.examples.length]), [['review:color-contrast', 14, 2, 5], ['review:aria-valid-attr-value', 1, 1, 1]]);
  assert.deepEqual(review[0].wcag, ['1.4.3']);
  const m = buildManual(d);
  assert.equal(m.checks.filter((c) => c.group === 'review').length, 2);
  assert.ok(m.checks.filter((c) => c.group === 'review').every((c) => c.session), 'every review check belongs to a session');
});

test('the components found are summarised per page and per component', () => {
  const d = data([pg('/', 'home', ['home'], { form: { count: 1 } }), pg('/a', 'single', [], { form: { count: 2 }, modal: { count: 1 } }), pg('/b', 'single', [])]);
  const s = componentsSummary(d);
  assert.deepEqual(s.pagesPer, { form: 2, modal: 1 });
  assert.deepEqual(Object.keys(s.byPage), [U('/'), U('/a')]);
});

test('every component that can trigger a check has a name in both languages', () => {
  const ids = new Set(CHECKS.map((c) => c.when).filter((w) => !['always', 'exists', 'multilingual', 'process'].includes(w)));
  for (const extra of ['payment', 'language-switcher']) ids.add(extra);
  for (const id of ids) assert.ok(en[`component.${id}`] && es[`component.${id}`], `component.${id}`);
});

test('cookie banner: found on some pages, with what the keyboard test says; or a warning when none was found', () => {
  const banner = (extra) => ({ 'cookie-banner': { count: 1, platform: 'generic', coverage: 0.1, covers: false, reachableWithKeyboard: true, firstInTabOrder: false, closableWithKeyboard: true, ...extra } });
  const d = data([pg('/', 'home', ['home'], banner()), pg('/a', 'single', [], banner({ covers: true, firstInTabOrder: true, closableWithKeyboard: false })), pg('/b', 'single', [])]);
  assert.deepEqual(cookieBannerSummary(d), { found: true, pages: 2, of: 3, platforms: ['generic'], covers: 1, firstInTabOrder: 1, reachableWithKeyboard: 2, closableWithKeyboard: 1, notClosableWithKeyboard: 1 });
  assert.deepEqual(cookieBannerSummary(data([pg('/', 'home', ['home'])])), { found: false, pages: 0, of: 1, platforms: [] });
  assert.equal(by(buildManual(d), 'cookie-banner').group, 'component');
  assert.equal(by(buildManual(d), 'cookie-banner').detail.closableWithKeyboard, false, 'closable only if it is so on every page');
  assert.equal(by(buildManual(data([pg('/', 'home', ['home'])])), 'cookie-banner').group, 'exists', 'no banner found: check if it exists');
});

test('every check belongs to one of the ten sessions, in order, and each session lists its pages once', async () => {
  const { SESSIONS, CHECKS, sessionOf } = await import('../src/manual/checks.js');
  assert.equal(SESSIONS.length, 10);
  for (const c of CHECKS) assert.ok(SESSIONS.includes(sessionOf(c)), `${c.id}: session`);
  for (const lang of [en, es]) for (const s of SESSIONS) assert.ok(lang[`manual.session.${s}`] && lang[`manual.session_need.${s}`], `session ${s}`);
  const m = buildManual(data([pg('/', 'home', ['home'], { form: {} })]));
  assert.ok(m.checks.every((c) => SESSIONS.includes(c.session)));
  const order = m.checks.map((c) => SESSIONS.indexOf(c.session));
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'checks come session by session');
  for (const s of SESSIONS) assert.equal(new Set(m.bySession[s].pages).size, m.bySession[s].pages.length, 'pages once');
  assert.equal(m.bySession.keyboard.count, m.checks.filter((c) => c.session === 'keyboard').length);
});
