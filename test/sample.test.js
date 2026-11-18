import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUrl, urlKey, sameSite, classifyUrl } from '../src/sample/urls.js';
import { mandatoryKind } from '../src/sample/mandatory.js';
import { describePages, templateType, detectLanguages } from '../src/sample/templates.js';
import { seededShuffle } from '../src/sample/rng.js';
import { selectSample } from '../src/sample/select.js';

const B = 'https://example.test';
const urls = (list) => list.map((p) => ({ url: B + p }));
const reasonsOf = (sample, path) => sample.pages.find((p) => p.url === B + path)?.reasons.map((r) => (r.detail ? `${r.code}:${r.detail}` : r.code));

test('normalises trailing slash, anchors, tracking parameters and the scheme', () => {
  assert.equal(normalizeUrl('https://Example.test/a/?utm_source=x&b=2&a=1&fbclid=z#top'), 'https://example.test/a?a=1&b=2');
  assert.equal(normalizeUrl('http://example.test/a', { scheme: 'https:' }), 'https://example.test/a');
  assert.equal(normalizeUrl('/x//y/', { base: B }), 'https://example.test/x/y');
  assert.equal(normalizeUrl('https://example.test/'), 'https://example.test/');
  assert.equal(normalizeUrl('mailto:a@b.c'), null);
  assert.equal(urlKey('http://www.example.test/a'), urlKey('https://example.test/a'));
  assert.ok(sameSite('https://www.example.test/', 'http://example.test/x'));
  assert.ok(!sameSite('https://example.test/', 'https://other.test/'));
});

test('classifies documents, non-HTML files and pages', () => {
  assert.equal(classifyUrl(B + '/files/menu.PDF'), 'document');
  assert.equal(classifyUrl(B + '/a.docx'), 'document');
  assert.equal(classifyUrl(B + '/logo.png'), 'other');
  assert.equal(classifyUrl(B + '/blog/post'), 'page');
});

test('finds mandatory pages in Spanish, English, Catalan and Italian', () => {
  assert.equal(mandatoryKind('/contacto'), 'contact');
  assert.equal(mandatoryKind('/it/contatti'), 'contact');
  assert.equal(mandatoryKind('/aviso-legal'), 'legal');
  assert.equal(mandatoryKind('/note-legali'), 'legal');
  assert.equal(mandatoryKind('/accessibilita'), 'accessibility');
  assert.equal(mandatoryKind('/accessibilitat'), 'accessibility');
  assert.equal(mandatoryKind('/cerca'), 'search');
  assert.equal(mandatoryKind('/blog/mi-historia'), null);
  assert.equal(mandatoryKind('Accesibilidad'), 'accessibility');
});

test('page type comes from the URL pattern', () => {
  assert.equal(templateType([]), 'home');
  assert.equal(templateType(['contacto']), 'single');
  assert.equal(templateType(['Blog', 'post-1']), 'blog/*');
  const { pages } = describePages(urls(['/blog/a', '/habitaciones/x/y', '/contacto']));
  assert.deepEqual(pages.map((p) => p.type), ['blog/*', 'habitaciones/*', 'single']);
});

test('detects language prefixes only with evidence and links translations', () => {
  assert.equal(detectLanguages(urls(['/go/a', '/go/b'])).size, 0, 'one folder is not a language');
  assert.deepEqual([...detectLanguages(urls(['/es/a', '/en/a']))].sort(), ['en', 'es']);
  const { pages } = describePages([
    { url: B + '/es/habitaciones/doble', alternates: [B + '/en/rooms/double'] },
    { url: B + '/en/rooms/double' },
    { url: B + '/es/contacto' },
    { url: B + '/en/contacto' },
  ]);
  const cluster = (path) => pages.find((p) => p.url === B + path).cluster;
  assert.equal(cluster('/es/habitaciones/doble'), cluster('/en/rooms/double'));
  assert.equal(cluster('/es/contacto'), cluster('/en/contacto'));
  assert.notEqual(cluster('/es/contacto'), cluster('/en/rooms/double'));
});

test('the seeded shuffle is repeatable and ignores the input order', () => {
  const a = seededShuffle(['d', 'a', 'c', 'b', 'e']);
  assert.deepEqual(a, seededShuffle(['e', 'b', 'c', 'a', 'd']));
  assert.equal(a.length, 5);
});

const SITE = ['/', '/blog/a', '/blog/b', '/blog/c', '/habitaciones/doble', '/habitaciones/suite', '/contacto', '/aviso-legal', '/buscar', '/nosotros', '/x/1', '/x/2', '/y/1', '/y/2']
  .filter((p) => p !== '/');

test('sample follows section 5.1: entered, home, critical, one per type, mandatory, then random', () => {
  const s = selectSample({
    entered: B + '/blog/a', home: B + '/', critical: [B + '/habitaciones/suite'], candidates: urls(SITE),
    notFound: B + '/no-existe-123', maxPages: 20,
  });
  assert.deepEqual(reasonsOf(s, '/blog/a'), ['entered', 'template:blog/*']);
  assert.deepEqual(reasonsOf(s, '/'), ['home']);
  assert.deepEqual(reasonsOf(s, '/habitaciones/suite'), ['critical', 'template:habitaciones/*']);
  assert.ok(reasonsOf(s, '/contacto').includes('mandatory:contact'));
  assert.ok(reasonsOf(s, '/aviso-legal').includes('mandatory:legal'));
  assert.ok(reasonsOf(s, '/buscar').includes('mandatory:search'));
  assert.deepEqual(reasonsOf(s, '/no-existe-123'), ['not-found']);
  assert.equal(s.pages.filter((p) => p.reasons.some((r) => r.code === 'template' && r.detail === 'x/*')).length, 1);
  assert.equal(s.pages.length, 15, 'everything fits under 20');
});

test('--max-pages caps the sample but entered and critical pages always stay', () => {
  const s = selectSample({ entered: B + '/blog/a', home: B + '/', critical: [B + '/blog/c', B + '/y/2'], candidates: urls(SITE), maxPages: 3 });
  assert.equal(s.pages.length, 4);
  assert.deepEqual(s.pages.map((p) => p.url).sort(), [B + '/', B + '/blog/a', B + '/blog/c', B + '/y/2'].sort());
  assert.ok(s.skipped.some((x) => x.code === 'max-pages'));
});

test('the sample is repeatable and the random pages depend on the seed only', () => {
  const run = (list) => selectSample({ entered: B + '/', home: B + '/', candidates: urls(list), maxPages: 6 }).pages.map((p) => p.url);
  assert.deepEqual(run(SITE), run([...SITE].reverse()));
});

test('multilingual: main language only, plus the home of every other language', () => {
  const list = [
    { url: B + '/es/habitaciones/doble', alternates: [B + '/en/rooms/double'] },
    { url: B + '/en/rooms/double' },
    { url: B + '/es/blog/a' }, { url: B + '/en/blog/a' },
    { url: B + '/es/contacto' }, { url: B + '/en/contacto' },
    { url: B + '/en/only-english/page' },
  ];
  const s = selectSample({ entered: B + '/es', home: B + '/', candidates: list, maxPages: 20 });
  const found = s.pages.map((p) => p.url);
  assert.ok(found.includes(B + '/es/habitaciones/doble'));
  assert.ok(!found.includes(B + '/en/rooms/double'), 'translation of a page already covered is skipped');
  assert.ok(!found.includes(B + '/en/blog/a'));
  assert.ok(!found.includes(B + '/en/contacto'));
  assert.ok(found.includes(B + '/en/only-english/page'), 'content with no main-language version is kept');
  assert.deepEqual(reasonsOf(s, '/en/'), ['language-home:en']);
  assert.deepEqual(s.languages.sort(), ['en', 'es']);
});

test('flat URLs: almost everything is a single page, so one of them is picked', () => {
  const s = selectSample({ entered: B + '/', home: B + '/', candidates: urls(['/a', '/b', '/c', '/d']), maxPages: 20 });
  const templates = s.pages.filter((p) => p.reasons.some((r) => r.code === 'template'));
  assert.equal(templates.length, 1);
  assert.equal(templates[0].reasons.find((r) => r.code === 'template').detail, 'single');
});

test('time left is recalculated from the pages already done', async () => {
  const { remainingSeconds, estimateSeconds } = await import('../src/scan/scanSite.js');
  assert.equal(remainingSeconds(10, 1, 10), null, 'too early to tell');
  assert.equal(remainingSeconds(20, 4, 10), 30);
  assert.equal(remainingSeconds(60, 10, 10), null, 'nothing left');
  assert.equal(estimateSeconds(20, 2), 120);
});
