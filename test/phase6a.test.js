import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSite } from './helpers/site.js';
import { classifyUrl, registrableDomain, isThirdParty } from '../src/scan/thirdParties.js';
import { summariseRequests } from '../src/scan/weight.js';
import { hasContactWay, findStatement } from '../src/scan/external.js';
import { buildMatrix } from '../src/analyze/matrix.js';
import { CRITERIA } from '../src/wcag/criteria.js';
import { externalSummary } from '../src/analyze/external.js';
import { beyondWcag } from '../src/analyze/beyond.js';
import { buildManual } from '../src/manual/generate.js';
import { weightSummary } from '../src/analyze/weight.js';

const CLI = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
const cli = (...args) => new Promise((resolve) => execFile(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'en_US.UTF-8' } }, (err, stdout, stderr) => resolve({ status: err ? err.code : 0, stdout, stderr })));

test('known providers are recognised, including hotel booking engines and Redsys', () => {
  const cases = {
    'https://be.siteminder.com/x': ['SiteMinder', 'booking'], 'https://book.cloudbeds.com/a': ['Cloudbeds', 'booking'],
    'https://app.mirai.com/b': ['Mirai', 'booking'], 'https://booking.roiback.com/': ['Roiback', 'booking'],
    'https://reservations.d-edge.com/': ['D-EDGE', 'booking'], 'https://be.synxis.com/': ['SynXis', 'booking'],
    'https://app.mews.com/': ['Mews', 'booking'], 'https://sis.redsys.es/pay': ['Redsys', 'payment'],
    'https://www.google.com/maps/embed?pb=1': ['Google Maps', 'map'], 'https://js.stripe.com/v3': ['Stripe', 'payment'],
  };
  for (const [url, [name, kind]] of Object.entries(cases)) assert.deepEqual(classifyUrl(url), { name, kind }, url);
  assert.equal(classifyUrl('https://www.google.com/search'), null);
  assert.equal(classifyUrl('https://unknown.example/x'), null);
});

test('third party means another registrable domain', () => {
  assert.equal(registrableDomain('www.shop.example.co.uk'), 'example.co.uk');
  assert.equal(registrableDomain('cdn.example.com'), 'example.com');
  assert.equal(isThirdParty('https://cdn.example.com/a.js', 'www.example.com'), false);
  assert.equal(isThirdParty('https://cdn.other.com/a.js', 'www.example.com'), true);
});

test('weight is split by type, with third parties, heaviest requests and image advice', () => {
  const KB = 1024;
  const req = (url, type, bytes, contentType = '') => ({ url, type, bytes, contentType });
  const requests = [
    req('https://example.com/', 'document', 10 * KB), req('https://example.com/big.png', 'image', 300 * KB, 'image/png'),
    req('https://example.com/ok.webp', 'image', 40 * KB, 'image/webp'), req('https://cdn.other.com/t.js', 'script', 250 * KB),
    req('https://example.com/f.woff2', 'font', 20 * KB), req('https://example.com/s.css', 'stylesheet', 5 * KB),
  ];
  const images = [
    { url: 'https://example.com/big.png', naturalWidth: 3000, shownWidth: 300, dpr: 1, hidden: false },
    { url: 'https://example.com/ok.webp', naturalWidth: 400, shownWidth: 400, dpr: 1, hidden: false },
  ];
  const w = summariseRequests(requests, images, 'https://example.com/');
  assert.equal(w.totalBytes, 625 * KB);
  assert.equal(w.byType.images.bytes, 340 * KB);
  assert.equal(w.byType.scripts.requests, 1);
  assert.deepEqual(w.thirdParty.map((t) => [t.domain, t.bytes]), [['other.com', 250 * KB]]);
  assert.equal(w.heaviest[0].url, 'https://example.com/big.png');
  assert.equal(w.heaviest.length, 5);
  const big = w.images.find((i) => i.url.endsWith('big.png'));
  assert.deepEqual([big.legacyFormat, big.oversized], [true, true]);
  const ok = w.images.find((i) => i.url.endsWith('ok.webp'));
  assert.deepEqual([ok.legacyFormat, ok.oversized], [false, false]);
});

test('weightSummary gives averages, maximums and recommendations without a grade', () => {
  const result = (viewport, bytes, images = [], thirdParty = []) => ({ viewport, weight: { totalBytes: bytes, requests: 3, byType: {}, thirdParty, thirdPartyBytes: 0, heaviest: [], images } });
  const data = { pages: [
    { url: 'https://e.com/', results: [result('desktop', 1000, [{ url: 'u1', bytes: 90000, legacyFormat: true, oversized: false }], [{ domain: 'x.com', bytes: 300000, requests: 1, scriptBytes: 300000 }])] },
    { url: 'https://e.com/a', results: [result('desktop', 3000)] },
  ] };
  const w = weightSummary(data);
  assert.equal(w.summary.desktop.averageBytes, 2000);
  assert.equal(w.summary.desktop.max.url, 'https://e.com/a');
  assert.equal(w.recommendations.legacyImages.count, 1);
  assert.equal(w.recommendations.heavyThirdPartyScripts[0].domain, 'x.com');
  assert.ok(!JSON.stringify(w).match(/grade|score|saving/i));
});

test('the matrix has the 55 criteria, never says "meets" and keeps fail, possible, pending and n/a apart', () => {
  const finding = (id, wcag, relatedWcag = [], extra = {}) => ({ id, wcag, relatedWcag, ...extra });
  const findings = [
    finding('link-name:rest', ['2.4.4', '4.1.2'], []),
    finding('select-name:rest', ['4.1.2'], ['1.3.1', '3.3.2']),
    finding('lhmh-menu-outside-nav:rest', [], ['1.3.1'], { own: true }),
  ];
  const manual = {
    generated: [{ id: 'reflow-320', group: 'zoom', wcag: ['1.4.10'], assist: { verdict: 'signs' } }, { id: 'kb-tab-walk', group: 'keyboard', wcag: ['2.1.1', '2.4.3'], assist: { verdict: 'signs' } }, { id: 'form-errors', group: 'component', wcag: ['3.3.1'] }],
    checks: [{ id: 'reflow-320' }, { id: 'kb-tab-walk' }],
  };
  const m = buildMatrix({ findings, manual });
  const by = Object.fromEntries(m.criteria.map((c) => [c.id, c]));
  assert.deepEqual(m.criteria.map((c) => c.id), CRITERIA);
  assert.equal(m.criteria.length, 55);
  assert.equal(by['2.4.4'].verdict, 'fail');
  assert.equal(by['4.1.2'].verdict, 'fail');
  assert.equal(by['1.3.1'].verdict, 'possible'); // related rule and own finding, never a confirmed failure
  assert.deepEqual(by['3.3.2'].sources.related, ['select-name:rest']);
  assert.equal(by['1.4.10'].verdict, 'possible'); // assisted signs
  assert.equal(by['2.1.1'].verdict, 'pending'); // the Tab walk only sums up the specific checks
  assert.equal(by['1.2.2'].verdict, 'na'); // no video found: its only check is for video
  assert.equal(by['3.3.1'].verdict, 'pending'); // form found
  assert.equal(by['2.4.7'].verdict, 'pending'); // always has a manual check
  assert.equal(by['2.1.4'].verdict, 'pending'); // "check if it exists" is not "not applicable"
  assert.equal(m.criteria.filter((c) => c.verdict === 'pass').length, 0);
  assert.equal(Object.values(m.counts).reduce((a, b) => a + b, 0), 55);
  assert.equal(m.incomplete, true);
  assert.equal(by['1.4.10'].sources.checks[0], 'reflow-320');
});

test('the statement is found by link or by the sample, and its contact way is read', async () => {
  const page = (links) => ({ url: 'https://e.com/', results: [{ external: { statementLinks: links } }] });
  const sample = { pages: [], warnings: [] };
  const withContact = await findStatement({ pages: [page([{ url: 'https://e.com/accesibilidad', text: 'Accesibilidad' }])], sample, fetchPage: async () => '<p>Escríbenos a <a href="mailto:a@e.com">a@e.com</a></p>' });
  assert.deepEqual([withContact.found, withContact.contact, withContact.url], [true, true, 'https://e.com/accesibilidad']);
  const without = await findStatement({ pages: [page([{ url: 'https://e.com/accesibilidad', text: 'Accesibilidad' }])], sample, fetchPage: async () => '<p>Compromiso con la accesibilidad.</p>' });
  assert.equal(without.contact, false);
  const unreadable = await findStatement({ pages: [page([{ url: 'https://e.com/accesibilidad', text: 'Accesibilidad' }])], sample, fetchPage: async () => { throw new Error('x'); } });
  assert.equal(unreadable.contact, null);
  const none = await findStatement({ pages: [page([])], sample: { pages: [], warnings: [{ code: 'mandatory-missing', detail: 'accessibility' }] }, fetchPage: async () => '' });
  assert.deepEqual([none.found, none.missingFromSample], [false, true]);
  assert.equal(hasContactWay('<p>Nothing here</p>'), false);
  assert.equal(hasContactWay('<form action="/x"></form>'), true);
});

test('third parties and documents are grouped and the invisible ones come last', () => {
  const ext = (frames, scripts, documents = []) => ({ external: { frames, scripts, documents, statementLinks: [] } });
  const data = {
    sample: { documents: [{ url: 'https://e.com/a.pdf', foundOn: 'https://e.com/sitemap.xml' }] },
    pages: [
      { url: 'https://e.com/', results: [ext([{ src: 'https://be.siteminder.com/book', title: 'Book' }], ['https://www.googletagmanager.com/gtm.js'], [{ url: 'https://e.com/a.pdf', text: 'Menu' }])] },
      { url: 'https://e.com/b', results: [ext([{ src: 'https://widgets.example.net/x', title: '' }], ['https://e.com/own.js'])] },
    ],
  };
  const s = externalSummary(data);
  assert.deepEqual(s.thirdParty.map((x) => [x.name, x.kind, x.visible, x.embedded]), [
    ['SiteMinder', 'booking', true, true], ['example.net', 'unclassified', true, true], ['Google Tag Manager', 'analytics', false, false],
  ]);
  assert.equal(s.documents.length, 1);
  assert.deepEqual(s.documents[0].foundOn.sort(), ['https://e.com/', 'https://e.com/sitemap.xml']);
});

test('oversized images are judged per viewport with its own pixel density', () => {
  const img = (oversized) => ({ url: 'u', bytes: 200000, contentType: 'image/webp', naturalWidth: 1200, shownWidth: 400, legacyFormat: false, oversized });
  const result = (viewport, oversized) => ({ viewport, weight: { totalBytes: 1, requests: 1, byType: {}, thirdParty: [], thirdPartyBytes: 0, heaviest: [], images: [img(oversized)] } });
  const page = (results) => ({ pages: [{ url: 'https://e.com/', results }] });
  // 1200 px is too much for 400 px at density 1 (desktop) but right for density 3 (mobile): no warning
  assert.equal(weightSummary(page([result('desktop', true), result('mobile', false)])).recommendations.oversizedImages.count, 0);
  assert.equal(weightSummary(page([result('desktop', true), result('mobile', true)])).recommendations.oversizedImages.count, 1);
  const r = summariseRequests([{ url: 'https://e.com/i.jpg', type: 'image', bytes: 200 * 1024, contentType: 'image/webp' }], [{ url: 'https://e.com/i.jpg', naturalWidth: 1200, shownWidth: 400, dpr: 3, hidden: false }], 'https://e.com/');
  assert.equal(r.images[0].oversized, false);
});

test('old image formats are only reported over 100 KB', () => {
  const at = (kb) => summariseRequests([{ url: 'https://e.com/i.png', type: 'image', bytes: kb * 1024, contentType: 'image/png' }], [{ url: 'https://e.com/i.png', naturalWidth: 100, shownWidth: 100, dpr: 1, hidden: false }], 'https://e.com/').images[0].legacyFormat;
  assert.deepEqual([at(60), at(99), at(101)], [false, false, true]);
});

test('accessibility overlays and toolbar plugins are detected and kept apart from the rest', () => {
  const page = (url, frames, scripts, toolbars = []) => ({ url, results: [{ external: { frames, scripts, documents: [], statementLinks: [], toolbars } }] });
  const data = { pages: [
    page('https://e.com/', [], ['https://cdn.userway.org/widget.js']),
    page('https://e.com/b', [], ['https://acsbapp.com/apps/app/dist/js/app.js'], ['#pojo-a11y-toolbar']),
    page('https://e.com/c', [], ['https://e.com/own.js']),
  ] };
  const { overlays } = beyondWcag(data);
  assert.deepEqual(overlays.map((o) => [o.name, o.kind, o.pageCount]), [['accessiBe', 'overlay', 1], ['UserWay', 'overlay', 1], ['toolbar', 'toolbar', 1]]);
  assert.equal(overlays.find((o) => o.kind === 'toolbar').detail, '#pojo-a11y-toolbar');
  assert.deepEqual(beyondWcag({ pages: [page('https://e.com/', [], [])] }).overlays, []);
});

test('3.1.2 is never "not applicable" and 2.5.7 also depends on carousels and maps', () => {
  const noCompon = { generated: [{ id: 'language-parts', group: 'exists', wcag: ['3.1.2'] }], checks: [{ id: 'language-parts' }] };
  assert.equal(buildMatrix({ findings: [], manual: noCompon }).criteria.find((c) => c.id === '3.1.2').verdict, 'pending');
  const none = { generated: [], checks: [] };
  assert.equal(buildMatrix({ findings: [], manual: none }).criteria.find((c) => c.id === '2.5.7').verdict, 'na');
  for (const withComponent of ['carousel', 'embed-focus', 'date-range']) {
    const m = { generated: [{ id: withComponent, group: 'component', wcag: ['2.5.7'] }], checks: [{ id: withComponent }] };
    assert.equal(buildMatrix({ findings: [], manual: m }).criteria.find((c) => c.id === '2.5.7').verdict, 'pending', withComponent);
  }
});

let site;
let other;
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(120 * 1024)]);
before(async () => {
  other = await startSite({ '/frame': '<!doctype html><title>Frame</title><p>widget', '/lib.js': { type: 'text/javascript', body: 'window.x=1;' } });
  site = await startSite({
    '/p': (req, base) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>W</title><meta name="viewport" content="width=device-width,initial-scale=1">
<body><main><h1>W</h1><img src="/big.png" alt="" width="40" height="40"><a href="/files/menu.pdf">Menu</a> <a href="/accessibility">Accessibility statement</a>
<iframe title="widget" src="${other.base.replace('127.0.0.1', 'localhost')}/frame"></iframe><script src="${other.base.replace('127.0.0.1', 'localhost')}/lib.js"></script></main></body></html>`,
    '/big.png': { type: 'image/png', body: PNG },
    '/accessibility': '<!doctype html><title>A</title><p>Our commitment. Write to us: <a href="mailto:a11y@example.com">a11y@example.com</a></p>',
  });
});
after(async () => { await site.close(); await other.close(); });

test('a real run measures weight, finds third parties, documents and the statement, and writes report.json', async () => {
  const out = await mkdtemp(path.join(os.tmpdir(), 'lhmh-'));
  const r = await cli(`${site.base}/p`, '--page', '--viewport', 'desktop', '--depth', 'quick', '--out', out);
  assert.equal(r.status, 0, r.stderr);
  const rep = JSON.parse(await readFile(path.join(out, 'report.json'), 'utf8'));
  assert.equal(rep.matrix.criteria.length, 55);
  assert.equal(rep.matrix.criteria.filter((c) => c.verdict === 'pass').length, 0);
  const w = rep.weight.pages[0];
  assert.ok(w.totalBytes > 120 * 1024 && w.byType.images.bytes > 120 * 1024, JSON.stringify(w.byType));
  assert.equal(rep.weight.recommendations.legacyImages.count, 1);
  assert.equal(rep.weight.recommendations.oversizedImages.count, 0); // 40x40 shown but the file is also tiny in pixels
  assert.ok(rep.external.thirdParty.some((x) => x.domains.includes('localhost') && x.embedded));
  assert.deepEqual(rep.external.documents.map((d) => d.url), [`${site.base}/files/menu.pdf`]);
  assert.equal(rep.external.statement.found, true);
  assert.equal(rep.external.statement.contact, true);
  assert.equal(rep.depth, 'quick');
  assert.ok(!('generated' in rep.manual));
  assert.deepEqual(rep.beyond.overlays, []);
  assert.match(r.stdout, /Third-party content found: .*localhost/);
  assert.match(r.stdout, /Accessibility statement: found at .*\/accessibility\./);
  assert.match(r.stdout, /Page weight \(information only, not a grade\)/);
  assert.match(r.stdout, /Coverage matrix \(55 criteria\)/);
  assert.doesNotMatch(r.stdout, /Cumple|\bMeets\b/);
  const findings = JSON.parse(await readFile(path.join(out, 'findings.json'), 'utf8'));
  assert.equal(findings.depth, 'quick');
});

test('strong repeated signs from the Tab walk become own findings; a one-off stays a sign', async () => {
  const { assistViolations, withAssistFindings, SKIP_LINK_BROKEN, FOCUS_INVISIBLE, FOCUS_OFFSCREEN } = await import('../src/analyze/assistFindings.js');
  const walk = (url, extra = {}) => ({ url, status: 'done', skip: { status: 'ok' }, invisible: [], offscreen: [], ...extra });
  const bad = { status: 'target-missing', first: { href: '#content', text: 'Skip' } };
  const data = {
    pages: [1, 2, 3, 4].map((n) => ({ url: `https://x.test/${n}`, results: [{ viewport: 'desktop', violations: [] }] })),
    assist: { tab: {
      'https://x.test/1': walk('https://x.test/1', { skip: bad, invisible: [{ selector: 'a.m', text: 'Work', tag: 'a' }], offscreen: [{ selector: 'a.t', text: 'Tool', tag: 'a' }] }),
      'https://x.test/2': walk('https://x.test/2', { skip: bad, invisible: [{ selector: 'a.m', text: 'Work', tag: 'a' }] }),
      'https://x.test/3': walk('https://x.test/3', { skip: bad }),
      'https://x.test/4': walk('https://x.test/4'),
    } },
  };
  const v = assistViolations(data);
  const ids = (url) => (v[url] ?? []).map((x) => x.id);
  assert.deepEqual(ids('https://x.test/1'), [SKIP_LINK_BROKEN, FOCUS_INVISIBLE]);
  assert.deepEqual(ids('https://x.test/3'), [SKIP_LINK_BROKEN]);
  assert.deepEqual(ids('https://x.test/4'), []);
  assert.ok(!Object.values(v).flat().some((x) => x.id === FOCUS_OFFSCREEN), '1 of 4 pages is below half');
  const enriched = withAssistFindings(data);
  assert.equal(enriched.pages[0].results[0].violations.length, 2);
  assert.equal(data.pages[0].results[0].violations.length, 0, 'the scan data is not changed');
  assert.ok(enriched.pages[0].results[0].violations.every((x) => x.own && x.relatedWcag.length));
});
