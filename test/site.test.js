import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSite, page, urlset, sitemapIndex } from './helpers/site.js';

const CLI = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
const cli = (...args) =>
  new Promise((resolve) =>
    execFile(process.execPath, [CLI, ...args, '--viewport', 'desktop', '--lang', 'en'], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'en_US.UTF-8' } },
      (err, stdout, stderr) => resolve({ status: err ? err.code : 0, stdout, stderr })));

const BAD = page('Bad', '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">');
const sites = [];
const open = async (routes) => { const s = await startSite(routes); sites.push(s); return s; };
after(() => Promise.all(sites.map((s) => s.close())));

async function run(base, args, startPath = '/') {
  const out = await mkdtemp(path.join(os.tmpdir(), 'lhmh-site-'));
  const r = await cli(base + startPath, ...args, '--out', out);
  const raw = r.status === 0 || r.status === 1 ? JSON.parse(await readFile(path.join(out, 'raw-results.json'), 'utf8').catch(() => 'null')) : null;
  return { ...r, raw, out, urls: raw?.pages.map((p) => p.url.replace(base, '')) };
}
const reasons = (raw, base, p) => raw.pages.find((x) => x.url === base + p).reasons.map((r) => (r.detail ? `${r.code}:${r.detail}` : r.code));

test('default mode: sitemap, one page per type, mandatory pages, 404 and a failing page', async () => {
  const routes = {};
  const s = await open(routes);
  const b = s.base;
  Object.assign(routes, {
    '/': BAD, '/blog/a': BAD, '/blog/b': BAD, '/rooms/x': page('Room'), '/contacto': page('Contact'),
    '/rota': { status: 500, body: 'boom' },
    '/carta.pdf': { type: 'application/pdf', body: '%PDF' },
    '/sitemap.xml': urlset([`${b}/`, `${b}/blog/a?utm_source=x`, `${b}/blog/b/`, `${b}/rooms/x`, `${b}/contacto`, `${b}/rota`, `${b}/carta.pdf`, 'https://elsewhere.test/z']),
  });
  const r = await run(b, []);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Sitemap found: 6 pages/);
  assert.match(r.stdout, /Going to analyse \d+ pages/);
  assert.match(r.stdout, /Pages analysed \(\d+\):/);
  assert.ok(r.urls.includes('/') && r.urls.includes('/contacto') && r.urls.includes('/rooms/x'));
  assert.ok(r.urls.some((u) => u.startsWith('/blog/')), 'one blog page');
  assert.ok(r.urls.includes('/lhmh-no-existe-4f2a9c'), 'made-up 404 URL');
  assert.ok(!r.urls.some((u) => u.includes('pdf')), 'documents are not analysed');
  assert.deepEqual(r.raw.sample.documents.map((d) => d.url.replace(b, '')), ['/carta.pdf']);
  assert.ok(reasons(r.raw, b, '/contacto').includes('mandatory:contact'));
  const broken = r.raw.pages.find((p) => p.url.endsWith('/rota'));
  assert.deepEqual(broken.results[0].error, { code: 'http', status: 500 }, 'a failing page is recorded and the scan goes on');
  const notFound = r.raw.pages.find((p) => p.url.endsWith('lhmh-no-existe-4f2a9c'));
  assert.equal(notFound.results[0].status, 404);
  assert.ok(notFound.results[0].violations, 'the 404 page is analysed');
  const { findings, sample } = JSON.parse(await readFile(path.join(r.out, 'findings.json'), 'utf8'));
  assert.ok(findings.every((f) => f.pages.length && f.pages.every((p) => p.startsWith(b))), 'every finding knows its pages');
  assert.ok(findings.every((f) => f.impact && f.effort && f.score > 0));
  assert.ok(sample.pages.every((p) => p.reasons.length));
  assert.equal(sample.robots, 'ignored');
});

test('--critical keeps the pages in order as a process, and missing mandatory pages are warned', async () => {
  const routes = {};
  const s = await open(routes);
  const b = s.base;
  for (const p of ['/', '/reservar', '/pago', '/confirmacion']) routes[p] = page('P' + p);
  routes['/sitemap.xml'] = urlset([`${b}/`, `${b}/reservar`, `${b}/pago`, `${b}/confirmacion`]);
  const r = await run(b, ['--critical', `${b}/reservar,/pago,/confirmacion`]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.raw.sample.process.map((p) => [p.step, p.url.replace(b, '')]), [[1, '/reservar'], [2, '/pago'], [3, '/confirmacion']]);
  assert.deepEqual(r.raw.pages.filter((p) => p.processStep).map((p) => p.processStep), [1, 2, 3]);
  assert.match(r.stdout, /critical path page, step 2/);
  for (const kind of ['contact', 'legal', 'accessibility', 'search']) {
    assert.ok(r.raw.sample.warnings.some((w) => w.code === 'mandatory-missing' && w.detail === kind), kind);
  }
  assert.match(r.stdout, /No accessibility statement page was found/);
});

test('warns about mandatory pages that did not fit in --max-pages', async () => {
  const routes = {};
  const s = await open(routes);
  const b = s.base;
  for (const p of ['/', '/blog/a', '/rooms/x', '/contacto', '/cookies']) routes[p] = page('P' + p);
  routes['/sitemap.xml'] = urlset([`${b}/`, `${b}/blog/a`, `${b}/rooms/x`, `${b}/contacto`, `${b}/cookies`]);
  const r = await run(b, ['--max-pages', '3']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /mandatory pages did not fit in the --max-pages limit and will not be analysed: .*404 page/);
  const w = r.raw.sample.warnings.find((x) => x.code === 'mandatory-limit');
  assert.ok(w.detail.includes('legal') && w.detail.includes('not-found'));
  assert.ok(!r.raw.sample.warnings.some((x) => x.code === 'mandatory-missing' && x.detail === 'legal'));
});

test('sitemap index (with a sitemap in robots.txt) and --max-pages', async () => {
  const routes = {};
  const s = await open(routes);
  const b = s.base;
  const many = Array.from({ length: 8 }, (_, i) => `${b}/blog/post-${i}`);
  Object.assign(routes, {
    '/': page('Home'),
    '/robots.txt': `User-agent: *\nDisallow:\nSitemap: ${b}/index.xml\n`,
    '/index.xml': sitemapIndex([`${b}/one.xml`, `${b}/two.xml`]),
    '/one.xml': urlset([`${b}/`, ...many.slice(0, 4)]),
    '/two.xml': urlset(many.slice(4)),
  });
  for (const u of many) routes[u.replace(b, '')] = page('Post');
  const r = await run(b, ['--max-pages', '4']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Sitemap found: 9 pages in 3 file\(s\)/);
  assert.ok(r.raw.pages.length <= 5, `limit respected (home and 404 are always tried), got ${r.raw.pages.length}`);
  const again = await run(b, ['--max-pages', '4']);
  assert.deepEqual(again.urls, r.urls, 'the same sample every time');
});

test('without a sitemap: the entered URL plus menu and footer links, nothing more', async () => {
  const routes = {};
  const s = await open(routes);
  const nav = `<nav><a href="/contacto">Contacto</a><a href="/servicios">Servicios</a><a href="/guia.pdf">Guía</a></nav><footer><a href="/aviso-legal">Legal</a></footer><p><a href="/escondida">Solo en el texto</a></p>`;
  Object.assign(routes, {
    '/': page('Home', nav), '/contacto': page('Contacto'), '/servicios': page('Servicios'), '/aviso-legal': page('Legal'), '/escondida': page('Escondida'),
  });
  const r = await run(s.base, []);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /No sitemap found/);
  assert.ok(r.urls.includes('/contacto') && r.urls.includes('/aviso-legal') && r.urls.includes('/servicios'));
  assert.ok(!r.urls.includes('/escondida'), 'links in the body are not followed');
  assert.equal(r.raw.sample.sitemapFound, false);
  assert.equal(r.raw.sample.documents.length, 1);
  assert.ok(r.raw.sample.warnings.some((w) => w.code === 'no-sitemap'));
});

test('without a sitemap and without nav: uses the same-site links of the whole home page', async () => {
  const routes = {};
  const s = await open(routes);
  Object.assign(routes, {
    '/': page('Home', '<a href="/uno">Uno</a> <a href="/dos">Dos</a> <a href="https://elsewhere.test/x">Fuera</a>'),
    '/uno': page('Uno'), '/dos': page('Dos'),
  });
  const r = await run(s.base, []);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.urls.includes('/uno') && r.urls.includes('/dos'));
  assert.ok(!r.urls.some((u) => u.includes('elsewhere')));
  assert.ok(r.raw.sample.warnings.some((w) => w.code === 'no-menu-links'));
  assert.match(r.stdout, /no usable links were found in the header, nav or footer/i);
  assert.ok(r.raw.timing.actualSeconds >= 0 && r.raw.timing.estimatedSeconds > 0);
  assert.match(r.stdout, /Time taken: .* \(first estimate: /);
});

test('multilingual: hreflang translations count once and every language gets its home', async () => {
  const routes = {};
  const s = await open(routes);
  const b = s.base;
  Object.assign(routes, {
    '/es': page('Inicio'), '/en': page('Home'), '/es/habitaciones/doble': page('Doble'), '/en/rooms/double': page('Double'),
    '/es/blog/a': page('A'), '/en/blog/a': page('A'),
    '/sitemap.xml': urlset([
      `${b}/es`, `${b}/en`,
      { loc: `${b}/es/habitaciones/doble`, alternates: [{ lang: 'en', href: `${b}/en/rooms/double` }] },
      { loc: `${b}/en/rooms/double`, alternates: [{ lang: 'es', href: `${b}/es/habitaciones/doble` }] },
      `${b}/es/blog/a`, `${b}/en/blog/a`,
    ]),
  });
  const r = await run(b, [], '/es');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.urls.includes('/es/habitaciones/doble') && r.urls.includes('/es/blog/a'));
  assert.ok(!r.urls.includes('/en/rooms/double'), 'the English translation is not repeated');
  assert.ok(!r.urls.includes('/en/blog/a'));
  assert.ok(r.urls.includes('/en'), 'the home of each language is included');
  assert.deepEqual(r.raw.sample.languages.sort(), ['en', 'es']);
  assert.ok(!r.raw.sample.warnings.some((w) => w.code === 'languages-no-hreflang'));
});

test('a URL that redirects to a page already in the sample counts once', async () => {
  const routes = {};
  const s = await open(routes);
  const b = s.base;
  Object.assign(routes, {
    '/': page('Home'), '/contacto': page('Contacto'),
    '/contact-us': { status: 301, headers: { location: '/contacto' }, body: '' },
    '/sitemap.xml': urlset([`${b}/`, `${b}/contacto`, `${b}/contact-us`]),
  });
  const r = await run(b, ['--max-pages', '10']);
  assert.equal(r.status, 0, r.stderr);
  const dup = r.raw.pages.find((p) => p.url.endsWith('/contact-us'));
  assert.equal(dup.skipped.code, 'redirect-duplicate');
  assert.equal(dup.results.length, 0);
  assert.match(r.stdout, /Not analysed again: it redirects to .*\/contacto/);
});

test('--urls replaces the automatic sample, ignores --max-pages and --page analyses only that URL', async () => {
  const routes = {};
  const s = await open(routes);
  const b = s.base;
  for (const p of ['/', '/a', '/b', '/c']) routes[p] = page('P' + p);
  routes['/sitemap.xml'] = urlset([`${b}/`, `${b}/blog/x`]);
  const file = path.join(await mkdtemp(path.join(os.tmpdir(), 'lhmh-urls-')), 'urls.txt');
  await writeFile(file, `# elegidas a mano\n${b}/a\n${b}/b\n/c\n${b}/guia.pdf\n`);
  const r = await run(b, ['--urls', file, '--max-pages', '1']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(['/', '/a', '/b'].every((u) => r.urls.includes(u)), 'listed pages and the entered URL');
  assert.ok(!r.urls.includes('/blog/x'), 'no automatic sample');
  assert.equal(r.raw.sample.documents.length, 1);
  const one = await run(b, ['--page'], '/a');
  assert.deepEqual(one.urls, ['/a']);
});

test('--respect-robots leaves out disallowed pages; by default they are analysed and the report says so', async () => {
  const routes = {};
  const s = await open(routes);
  const b = s.base;
  Object.assign(routes, {
    '/': page('Home'), '/privado/x': page('Privado'), '/publico/x': page('Publico'),
    '/robots.txt': 'User-agent: *\nDisallow: /privado/\n',
    '/sitemap.xml': urlset([`${b}/`, `${b}/privado/x`, `${b}/publico/x`]),
  });
  const ignored = await run(b, []);
  assert.ok(ignored.urls.includes('/privado/x'));
  assert.equal(ignored.raw.sample.robots, 'ignored');
  assert.match(ignored.stdout, /Disallow rules of robots\.txt are not applied/);
  const respected = await run(b, ['--respect-robots']);
  assert.ok(!respected.urls.includes('/privado/x'));
  assert.equal(respected.raw.sample.robots, 'respected');
  assert.ok(respected.raw.sample.skipped.some((x) => x.code === 'robots'));
  assert.match(respected.stdout, /1 page was left out because robots\.txt/);
});

test('invalid new options are rejected', async () => {
  const s = await open({ '/': page('Home') });
  for (const args of [['--max-pages', '0'], ['--sitemap', 'nope'], ['--urls', '/no/such/file.txt'], ['--critical', 'https://other.test/x']]) {
    assert.equal((await cli(s.base + '/', ...args)).status, 2, args.join(' '));
  }
});
