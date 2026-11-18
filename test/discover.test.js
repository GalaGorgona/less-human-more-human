import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { discoverSitemap, parseSitemap, parseRobots, isAllowedByRobots, cleanEntries, cleanLinks } from '../src/scan/discover.js';
import { startSite, urlset, sitemapIndex } from './helpers/site.js';

let site;
before(async () => {
  const routes = {};
  site = await startSite(routes);
  const b = site.base;
  Object.assign(routes, {
    '/robots.txt': `User-agent: Googlebot\nDisallow: /nada\n\nUser-agent: *\nDisallow: /privado/\nDisallow: /*.pdf$\nSitemap: ${b}/sitemap-index.xml\n`,
    '/sitemap-index.xml': sitemapIndex([`${b}/s1.xml`, `${b}/s2.xml.gz`, `${b}/roto.xml`, `${b}/loop.xml`]),
    '/s1.xml': urlset([`${b}/`, `${b}/blog/a`, `${b}/carta.pdf`]),
    '/s2.xml.gz': { type: 'application/gzip', body: gzipSync(urlset([`${b}/contacto`, { loc: `${b}/es/x`, alternates: [{ lang: 'en', href: `${b}/en/x` }] }])) },
    '/roto.xml': { status: 500, body: 'error' },
    '/loop.xml': sitemapIndex([`${b}/sitemap-index.xml`]),
  });
});
after(() => site.close());

test('parses a sitemap with hreflang alternates and a sitemap index', () => {
  const a = parseSitemap(urlset([{ loc: 'https://e.test/es', alternates: [{ lang: 'en', href: 'https://e.test/en' }] }, 'https://e.test/x']));
  assert.deepEqual(a.entries, [{ loc: 'https://e.test/es', alternates: ['https://e.test/en'] }, { loc: 'https://e.test/x', alternates: [] }]);
  assert.deepEqual(parseSitemap(sitemapIndex(['https://e.test/a.xml'])), { kind: 'index', sitemaps: ['https://e.test/a.xml'] });
  assert.deepEqual(parseSitemap('<html>not a sitemap</html>').entries, []);
});

test('reads Sitemap lines and the Disallow rules of the * group only', () => {
  const r = parseRobots('User-agent: bot\nDisallow: /a\n\nUser-agent: *\nDisallow: /b/\nSitemap: https://e.test/s.xml\n');
  assert.deepEqual(r, { sitemaps: ['https://e.test/s.xml'], disallow: ['/b/'] });
  assert.ok(!isAllowedByRobots('/b/x', ['/b/']));
  assert.ok(isAllowedByRobots('/c', ['/b/']));
  assert.ok(!isAllowedByRobots('/files/menu.pdf', ['/*.pdf$']));
  assert.ok(isAllowedByRobots('/files/menu.pdf?x=1', ['/*.pdf$']));
});

test('follows the sitemap from robots.txt, through an index, gzip, errors and loops', async () => {
  const d = await discoverSitemap(site.base);
  assert.equal(d.found, true);
  assert.deepEqual(d.entries.map((e) => e.loc.replace(site.base, '')).sort(), ['/', '/blog/a', '/carta.pdf', '/contacto', '/es/x'].sort());
  assert.deepEqual(d.disallow, ['/privado/', '/*.pdf$']);
  assert.ok(d.warnings.some((w) => w.code === 'sitemap-failed' && w.url.endsWith('/roto.xml')));
  assert.equal(d.sources.filter((s) => s.endsWith('sitemap-index.xml')).length, 1, 'the loop is visited once');
});

test('--sitemap uses only the given sitemap, and a missing sitemap is not an error', async () => {
  const one = await discoverSitemap(site.base, { sitemapUrl: `${site.base}/s1.xml` });
  assert.equal(one.entries.length, 3);
  assert.deepEqual(one.disallow, []);
  const none = await startSite({});
  const d = await discoverSitemap(none.base);
  assert.equal(d.found, false);
  assert.deepEqual(d.warnings, []);
  await none.close();
});

test('cleans entries: same site only, normalised, documents apart', () => {
  const { candidates, documents, outside } = cleanEntries(
    [
      { loc: 'https://example.test/a/?utm_source=x', alternates: [] },
      { loc: 'http://www.example.test/a', alternates: [] },
      { loc: 'https://other.test/z', alternates: [] },
      { loc: 'https://example.test/menu.pdf', alternates: [] },
      { loc: 'https://example.test/logo.png', alternates: [] },
    ],
    { site: 'https://example.test/', foundOn: 'sitemap' },
  );
  assert.deepEqual(candidates.map((c) => c.url), ['https://example.test/a']);
  assert.deepEqual(documents, [{ url: 'https://example.test/menu.pdf', foundOn: 'sitemap' }]);
  assert.equal(outside, 1);
});

test('cleans menu links and keeps their text', () => {
  const r = cleanLinks(
    [{ href: 'https://example.test/contacto/', text: 'Contacto' }, { href: 'https://example.test/guia.pdf', text: 'Guía' }, { href: 'mailto:a@b.c', text: 'mail' }],
    { site: 'https://example.test/', foundOn: 'https://example.test/' },
  );
  assert.deepEqual(r.candidates.map((c) => c.url), ['https://example.test/contacto']);
  assert.equal(r.linkTexts['https://example.test/contacto'], 'Contacto');
  assert.equal(r.documents.length, 1);
});
