import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startSite } from './helpers/site.js';
import { zoomPage } from '../src/assist/zoom.js';
import { walkPage } from '../src/assist/tabWalk.js';
import { analyseConsistency } from '../src/assist/consistency.js';
import { probeConsistency } from '../src/scan/consistency.js';

let browser, site;
const html = (head, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>T</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;font:16px sans-serif}${head}</style><body>${body}</body></html>`;
const routes = {
  '/zoom-clip': html('.c{width:30%;height:24px;overflow:hidden}', '<div class="c">A fairly long sentence of text that needs room</div>'),
  '/spacing-clip': html('.c{width:200px;height:20px;overflow:hidden;font-size:14px}', '<div class="c">Twenty five chars of text</div>'),
  '/zoom-calm': html('p{max-width:600px}', '<p>Some text that wraps without any problem when the window gets narrower or the spacing grows.</p>'),
  '/offscreen': html('a.t{position:fixed;left:3000px;top:10px} a{margin:8px;display:inline-block} a:focus{outline:3px solid blue}', '<a href="#1">One</a><a class="t" href="#2">Toolbar</a><a href="#3">Three</a>'),
  '/consistency': html('', '<header><nav><a href="/a">Home</a><a href="/b">Work</a><a href="/c">About</a></nav></header><form role="search"><input type="search"></form><footer><a href="/contact">Contact</a><a href="/sitemap">Site map</a></footer>'),
};
before(async () => { browser = await chromium.launch(); site = await startSite(routes); });
after(async () => { await browser.close(); await site.close(); });

test('zoom 200%: text that no longer fits its box is a sign; a calm page is not', async () => {
  const bad = await zoomPage(browser, `${site.base}/zoom-clip`);
  assert.equal(bad.status, 'signs');
  assert.ok(bad.zoom.clipped.length >= 1, 'cut off at 200%');
  const calm = await zoomPage(browser, `${site.base}/zoom-calm`);
  assert.equal(calm.status, 'no-signs');
});

test('text spacing: text that gets cut off with the WCAG spacing is a sign, and only what is new counts', async () => {
  const bad = await zoomPage(browser, `${site.base}/spacing-clip`);
  assert.equal(bad.status, 'signs');
  assert.ok(bad.spacing.clipped.length >= 1);
  assert.equal(bad.zoom.clipped.length, 0, 'the normal page already fits');
});

test('a focus that lands entirely off screen is reported apart from an invisible focus', async () => {
  const w = await walkPage(browser, `${site.base}/offscreen`, { maxPresses: 20 });
  assert.equal(w.offscreen.length, 1);
  assert.match(w.offscreen[0].selector, /a\.t/);
  assert.ok(!w.invisible.some((i) => /a\.t/.test(i.selector)), 'not counted as an invisible focus');
  assert.ok(w.reached >= 3, 'counts the distinct elements the Tab key reached');
});

test('the page probe finds the menu, the help links, the search and the site map', async () => {
  const context = await browser.newContext();
  const p = await context.newPage();
  await p.goto(`${site.base}/consistency`);
  const r = await p.evaluate(probeConsistency);
  await context.close();
  assert.deepEqual(r.nav, ['Home', 'Work', 'About']);
  assert.ok(r.search && r.sitemap);
  assert.ok(r.help.some((h) => h.kind === 'contact' && h.where === 'footer'));
});

test('consistency compares the menu order, the names of destinations and the place of the help', () => {
  const page = (url, nav, text = 'About', where = 'footer') => ({ url, nav, links: [{ href: '/about', text }], help: [{ kind: 'contact', where, text: 'Contact' }], search: true, sitemap: false });
  const same = analyseConsistency([page('a', ['Home', 'Work', 'About']), page('b', ['Home', 'Work', 'About']), page('c', ['Home', 'Work', 'About'])]);
  assert.equal(same.status, 'no-signs');
  const order = analyseConsistency([page('a', ['Home', 'Work', 'About']), page('b', ['Home', 'Work', 'About']), page('c', ['About', 'Home', 'Work'])]);
  assert.equal(order.status, 'signs');
  assert.deepEqual(order.order.map((o) => o.url), ['c']);
  const names = analyseConsistency([page('a', ['Home'], 'About'), page('b', ['Home'], 'Who we are')]);
  assert.equal(names.names.length, 1);
  const help = analyseConsistency([page('a', ['Home'], 'About', 'footer'), page('b', ['Home'], 'About', 'header')]);
  assert.equal(help.help[0].kind, 'contact');
  assert.equal(analyseConsistency([page('a', ['Home'])]).status, 'unable', 'one page cannot be compared');
});
