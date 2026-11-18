import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUrl, urlKey, sameSite, classifyUrl } from '../src/sample/urls.js';
import { mandatoryKind } from '../src/sample/mandatory.js';
import { describePages, templateType, detectLanguages, isArchiveType, isFlatSite } from '../src/sample/templates.js';
import { seededShuffle, seededWeightedOrder } from '../src/sample/rng.js';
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
  assert.deepEqual(reasonsOf(s, '/habitaciones/suite'), ['critical:1', 'template:habitaciones/*']);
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
  assert.equal(estimateSeconds(20, 2), 140, 'page analysis alone: 7 s per page and viewport, two at a time');
  const { assistSeconds } = await import('../src/scan/scanSite.js');
  assert.ok(assistSeconds(20, 'full') > assistSeconds(20, 'quick'), 'quick mode is cheaper');
  assert.equal(estimateSeconds(20, 2, 'full'), 140 + assistSeconds(20, 'full'));
});

test('cookies and privacy pages count as legal pages', () => {
  assert.equal(mandatoryKind('/politica-de-cookies'), 'legal');
  assert.equal(mandatoryKind('/privacy-policy'), 'legal');
  assert.equal(mandatoryKind('/politica-de-privacidad'), 'legal');
});

test('reports the mandatory pages that were not found', () => {
  const s = selectSample({ entered: B + '/', home: B + '/', candidates: urls(['/contacto', '/blog/a']), maxPages: 20 });
  assert.deepEqual(s.missing, ['legal', 'accessibility', 'search']);
  const all = selectSample({ entered: B + '/', home: B + '/', candidates: urls(['/contacto', '/cookies', '/accesibilidad', '/buscar']), maxPages: 20 });
  assert.deepEqual(all.missing, []);
});

test('critical path pages keep their order as steps of one process', () => {
  const s = selectSample({
    entered: B + '/', home: B + '/', critical: [B + '/pago', B + '/reservar', B + '/pago', B + '/confirmacion'],
    candidates: urls(['/blog/a']), maxPages: 20,
  });
  const steps = s.pages.flatMap((p) => p.reasons.filter((r) => r.code === 'critical').map((r) => [r.detail, p.url.replace(B, '')]));
  assert.deepEqual(steps, [['1', '/pago'], ['2', '/reservar'], ['3', '/confirmacion']]);
});

test('archives (tags, categories) are recognised as such', () => {
  for (const t of ['tag/*', 'category/*', 'categoria/*', 'etiqueta/*', 'portfolio-category/*', 'portfolio_tag/*', 'author/*']) assert.ok(isArchiveType(t), t);
  for (const t of ['blog/*', 'portfolio_page/*', 'single', 'home', 'tags']) assert.ok(!isArchiveType(t), t);
});

test('random picks prefer content pages over tag and category archives', () => {
  let content = 0;
  let archive = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const first = seededWeightedOrder([{ value: 'tag', weight: 0.25 }, { value: 'post', weight: 1 }], seed)[0];
    if (first === 'post') content++; else archive++;
  }
  assert.ok(content > archive * 2, `content ${content} vs archive ${archive}`);
  assert.deepEqual(seededWeightedOrder([{ value: 'a', weight: 1 }, { value: 'b', weight: 0.25 }], 7), seededWeightedOrder([{ value: 'b', weight: 0.25 }, { value: 'a', weight: 1 }], 7));
  const SITE2 = [...Array.from({ length: 10 }, (_, i) => `/tag/t${i}`), ...Array.from({ length: 10 }, (_, i) => `/blog/p${i}`)];
  const s = selectSample({ entered: B + '/', home: B + '/', candidates: urls(SITE2), maxPages: 8 });
  const randoms = s.pages.filter((p) => p.reasons.every((r) => r.code === 'random')).map((p) => p.url);
  assert.ok(randoms.filter((u) => u.includes('/blog/')).length >= randoms.filter((u) => u.includes('/tag/')).length);
});

test('the flat-site warning fires when single-level pages are the biggest group', () => {
  const flat = describePages(urls(['/a', '/b', '/c', '/d', '/blog/x', '/blog/y'])).pages;
  assert.equal(isFlatSite(flat), true, '4 single pages beat 2 blog pages');
  const mixed = describePages(urls(['/a', '/b', '/blog/x', '/blog/y', '/blog/z', '/tag/q'])).pages;
  assert.equal(isFlatSite(mixed), false);
  assert.equal(isFlatSite(describePages(urls(['/a', '/b'])).pages), false, 'too few pages to tell');
});

test('mandatory pages left out by --max-pages are marked, not treated as missing', () => {
  const s = selectSample({ entered: B + '/', home: B + '/', candidates: urls(['/blog/a', '/habitaciones/x', '/contacto', '/cookies']), notFound: B + '/no-existe', maxPages: 3 });
  assert.deepEqual(s.skipped.filter((x) => x.mandatory).map((x) => x.mandatory).sort(), ['contact', 'legal', 'not-found']);
  assert.ok(!s.missing.includes('contact') && !s.missing.includes('legal'));
});

const many = (prefix, n) => Array.from({ length: n }, (_, i) => `/${prefix}/p${i}`);
const extrasOf = (s) => s.pages.filter((p) => p.reasons.some((r) => r.code === 'template-extra'));

test('up to 3 pages per page type, so shared templates can be detected', () => {
  const s = selectSample({ entered: B + '/', home: B + '/', candidates: urls([...many('blog', 6), ...many('rooms', 2)]), maxPages: 20 });
  const blog = s.pages.filter((p) => p.type === 'blog/*');
  assert.ok(blog.length >= 3);
  assert.equal(extrasOf(s).filter((p) => p.type === 'blog/*').length, 2, 'one by template, two extra');
  assert.equal(extrasOf(s).filter((p) => p.type === 'rooms/*').length, 0, 'a type with fewer than 3 pages is not topped up');
});

test('the extra pages are at most half of --max-pages', () => {
  const s = selectSample({ entered: B + '/', home: B + '/', candidates: urls([...many('a', 6), ...many('b', 6), ...many('c', 6), ...many('d', 6)]), maxPages: 10 });
  assert.equal(extrasOf(s).length, 5);
  assert.equal(s.pages.length, 10);
});

test('tag and category archives and standalone pages stay at one page', () => {
  const s = selectSample({ entered: B + '/', home: B + '/', candidates: urls([...many('tag', 6), ...many('category', 6), '/a', '/b', '/c', '/d']), maxPages: 20 });
  assert.equal(extrasOf(s).length, 0);
});

test('every page of the sample keeps its type, and the made-up 404 URL is "not-found"', () => {
  const s = selectSample({ entered: B + '/blog/a', home: B + '/', candidates: urls(['/blog/a', '/blog/b', '/contacto']), notFound: B + '/no-existe', maxPages: 20 });
  const typeOf = (path) => s.pages.find((p) => p.url === B + path).type;
  assert.deepEqual([typeOf('/'), typeOf('/blog/a'), typeOf('/contacto'), typeOf('/no-existe')], ['home', 'blog/*', 'single', 'not-found']);
});
