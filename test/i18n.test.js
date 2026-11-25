import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { dictionary, createT, detectLang, axeHelp } from '../src/i18n/index.js';
import { EXPLAINED_RULES, explain, wcagName } from '../src/analyze/explanations.js';

const en = dictionary('en');
const es = dictionary('es');

test('en.json and es.json have exactly the same keys', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(es).sort());
});

test('no text is empty and placeholders match between languages', () => {
  const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  for (const key of Object.keys(en)) {
    assert.ok(en[key].trim() && es[key].trim(), `empty text for ${key}`);
    assert.equal(vars(en[key]), vars(es[key]), `placeholders differ for ${key}`);
  }
});

test('every literal key used in the code exists in the language files', () => {
  const root = fileURLToPath(new URL('../src', import.meta.url));
  const files = [];
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).forEach((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.js') && files.push(path.join(dir, e.name)));
  walk(root);
  for (const file of files) {
    const code = readFileSync(file, 'utf8');
    for (const m of code.matchAll(/\b(?:t|x)\(\s*'([a-z0-9_.-]+)'/g)) assert.ok(m[1] in en, `${m[1]} (${file}) missing`);
    for (const m of code.matchAll(/\b(?:t\.plural|xp)\(\s*'([a-z0-9_.-]+)'/g)) {
      assert.ok(`${m[1]}_one` in en && `${m[1]}_other` in en, `${m[1]} plural keys (${file}) missing`);
    }
  }
});

test('every explained rule has title, what, who and fix in both languages', () => {
  for (const id of Object.keys(EXPLAINED_RULES)) {
    for (const lang of ['en', 'es']) {
      const e = explain(id, createT(lang));
      for (const part of ['title', 'what', 'who', 'fix']) assert.ok(e[part] && !e[part].startsWith('rule.'), `${id}.${part} (${lang})`);
      assert.equal(typeof e.draft, 'boolean');
    }
  }
  assert.equal(explain('not-a-rule', createT('en')), null);
});

test('Spanish WCAG names are provisional, English ones are not', () => {
  assert.deepEqual(wcagName('1.4.3', createT('es')), { id: '1.4.3', name: 'Contraste (mínimo)', provisional: true });
  assert.equal(wcagName('1.4.3', createT('en')).provisional, false);
  assert.equal(wcagName('9.9.9', createT('en')).name, null);
});

test('system language: Spanish if it starts with es, English otherwise', () => {
  assert.equal(detectLang({ LANG: 'es_ES.UTF-8' }), 'es');
  assert.equal(detectLang({ LC_ALL: 'en_US.UTF-8', LANG: 'es_ES.UTF-8' }), 'en');
  assert.equal(detectLang({ LANG: 'fr_FR.UTF-8' }), 'en');
});

test('plural picks the right form and axe help uses its Spanish text when it has one', () => {
  const t = createT('en');
  assert.match(t.plural('cli.rule_line', 1, { impact: 'x', rule: 'r', help: 'h' }), /\(1 element\)/);
  assert.match(t.plural('cli.rule_line', 3, { impact: 'x', rule: 'r', help: 'h' }), /\(3 elements\)/);
  assert.equal(axeHelp({ id: 'image-alt', help: 'English' }, 'es'), 'Las imágenes deben tener texto alternativo');
  assert.equal(axeHelp({ id: 'target-size', help: 'English' }, 'es'), 'English', 'falls back when axe has no translation');
  assert.equal(axeHelp({ id: 'image-alt', help: 'English' }, 'en'), 'English');
});

test('Spanish axe help texts write "zoom", never "zum"', async () => {
  const { axeHelp } = await import('../src/i18n/index.js');
  assert.equal(axeHelp({ id: 'meta-viewport', help: 'Zooming and scaling must not be disabled' }, 'es'), 'No debe impedirse el zoom y la ampliación');
  for (const id of ['meta-viewport', 'meta-viewport-large']) assert.doesNotMatch(axeHelp({ id, help: '' }, 'es'), /\bzum\b/i);
});

test('no visible text mentions the spec file or its sections', () => {
  for (const lang of ['en', 'es']) {
    for (const [key, value] of Object.entries(createT(lang).dict ?? JSON.parse(readFileSync(new URL(`../src/i18n/${lang}.json`, import.meta.url), 'utf8')))) {
      assert.ok(!/CLAUDE\.md|\bapartado \d|\bsection \d+\.\d/i.test(String(value)), `${lang}:${key}`);
    }
  }
});
