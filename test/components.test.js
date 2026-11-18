import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startSite, page } from './helpers/site.js';
import { scanInViewport } from '../src/scan/scanPage.js';
import { MENU_OUTSIDE_NAV } from '../src/scan/scanPage.js';

let browser, site;
const routes = {
  '/plain': page('Plain', '<p>Nothing special here.</p>'),
  '/form': page('Form', '<form action="/x"><label>Name <input name="n"></label><button>Send</button></form>'),
  '/search': page('Search', '<form role="search"><input type="search" name="q" aria-label="Search"><button>Go</button></form>'),
  '/nofrom': page('Group', '<div class="box"><label>Email <input name="e"></label><button type="submit">Send</button></div>'),
  '/modal': page('Modal', '<button aria-haspopup="dialog">Open</button><button data-bs-toggle="modal" data-bs-target="#m">Other</button><div role="dialog" aria-label="D" hidden>Hi</div>'),
  '/carousel': page('Carousel', '<div class="swiper"><div>1</div></div>'),
  '/video': page('Video', '<video controls src="/v.mp4"></video><iframe title="y" src="https://www.youtube.com/embed/x"></iframe>'),
  '/bgvideo': page('Background video', '<video autoplay muted loop playsinline src="/v.mp4"></video>'),
  '/audio': page('Audio', '<audio controls src="/a.mp3"></audio><audio autoplay src="/b.mp3"></audio>'),
  '/dates': page('Dates', '<label>Date <input type="date"></label><div role="slider" aria-valuenow="1" tabindex="0" aria-label="s"></div>'),
  '/embed': page('Embed', '<iframe title="map" src="https://www.google.com/maps/embed?pb=1" width="10" height="10"></iframe>'),
  '/cookies': page('Cookies', '<div id="onetrust-banner-sdk" style="position:fixed;left:0;top:0;width:100%;height:100%;background:#fff">Cookies <button>OK</button></div>'),
  '/cookies-small': page('Cookies small', '<div id="CybotCookiebotDialog" style="position:fixed;bottom:0;left:0;width:200px;height:50px">Cookies</div>'),
  '/login': page('Login', '<form><label>Password <input type="password" name="p"></label><div class="g-recaptcha" data-sitekey="k"></div></form>'),
  '/pay': page('Pay', '<iframe title="pay" src="https://js.stripe.com/v3/elements-inner.html"></iframe>'),
  '/anim': page('Animations', '<style>@keyframes spin{to{transform:rotate(1turn)}}.s{animation:spin 1s infinite}</style><div class="s">o</div>'),
  '/anim-rm': page('Animations rm', '<style>@keyframes spin{to{transform:rotate(1turn)}}.s{animation:spin 1s infinite}@media (prefers-reduced-motion: reduce){.s{animation:none}}</style><div class="s">o</div>'),
  '/lang': page('Languages', '<link rel="alternate" hreflang="es" href="/es"><link rel="alternate" hreflang="en" href="/en">'),
  '/time': page('Time', '<p>Your session will expire in 5 minutes.</p>'),
  '/menu-header': `<!doctype html><html lang="en"><meta charset="utf-8"><title>M</title><body><header><ul class="main-menu"><li><a href="/a">A</a></li><li><a href="/b">B</a></li><li><a href="/c">C</a></li></ul></header><main><h1>M</h1></main></body></html>`,
  '/menu-nav': `<!doctype html><html lang="en"><meta charset="utf-8"><title>M</title><body><header><nav aria-label="Main"><ul class="main-menu"><li><a href="/a">A</a></li><li><a href="/b">B</a></li><li><a href="/c">C</a></li></ul></nav></header><main><h1>M</h1></main></body></html>`,
  '/menu-bare': `<!doctype html><html lang="en"><meta charset="utf-8"><title>M</title><body><div class="menu"><a href="/a">A</a><a href="/b">B</a><a href="/c">C</a></div><div><h1>M</h1></div></body></html>`,
  '/menu-skip': `<!doctype html><html lang="en"><meta charset="utf-8"><title>M</title><body><a href="#main">Skip to content</a><div class="menu"><a href="/a">A</a><a href="/b">B</a><a href="/c">C</a></div><div id="main"><h1>M</h1></div></body></html>`,
  '/related': page('Related', '<h2>Related</h2><ul class="related-posts"><li><a href="/a">A</a></li><li><a href="/b">B</a></li><li><a href="/c">C</a></li></ul><ul class="pagination"><li><a href="/1">1</a></li><li><a href="/2">2</a></li><li><a href="/3">3</a></li></ul>'),
};

before(async () => {
  browser = await chromium.launch();
  site = await startSite(routes);
});
after(async () => {
  await browser.close();
  await site.close();
});

const scan = async (path, viewport = 'desktop') => scanInViewport(browser, site.base + path, viewport);
const ids = (r) => Object.keys(r.components).sort();

test('a plain page has no components', async () => {
  const r = await scan('/plain');
  assert.deepEqual(ids(r), []);
});

test('forms: form elements, groups of fields with a submit button but no form, and not a search box', async () => {
  assert.deepEqual((await scan('/form')).components.form, { count: 1, forms: 1, groups: 0 });
  assert.deepEqual((await scan('/nofrom')).components.form, { count: 1, forms: 0, groups: 1 });
  assert.equal((await scan('/search')).components.form, undefined);
});

test('modals: the dialog and the buttons that open it', async () => {
  const m = (await scan('/modal')).components.modal;
  assert.deepEqual([m.dialogs, m.openers], [1, 2]);
});

test('carousel, date pickers and sliders, embedded content, payment', async () => {
  assert.ok((await scan('/carousel')).components.carousel);
  assert.equal((await scan('/dates')).components['date-range'].count, 2);
  const e = (await scan('/embed')).components;
  assert.deepEqual(e.embed.hosts, ['www.google.com']);
  assert.ok(e['third-party']);
  assert.ok((await scan('/pay')).components.payment);
});

test('video: normal video and embedded video apart from the background video; audio that starts by itself', async () => {
  const v = (await scan('/video')).components;
  assert.equal(v.video.count, 2);
  assert.equal(v['video-background'], undefined);
  const b = (await scan('/bgvideo')).components;
  assert.equal(b['video-background'].count, 1);
  assert.equal(b.video, undefined, 'a background video is not a normal video');
  assert.equal(b['autoplay-media'], undefined, 'it is muted');
  const a = (await scan('/audio')).components;
  assert.equal(a.audio.count, 2);
  assert.equal(a['autoplay-media'].count, 1);
});

test('cookie banner: platform and whether it covers the screen', async () => {
  assert.deepEqual((await scan('/cookies')).components['cookie-banner'], { count: 1, platform: 'onetrust', covers: true });
  assert.deepEqual((await scan('/cookies-small')).components['cookie-banner'], { count: 1, platform: 'cookiebot', covers: false });
});

test('login with captcha, time limit and language selector', async () => {
  assert.deepEqual((await scan('/login')).components['login-captcha'], { count: 2, login: 1, captcha: 1 });
  assert.ok((await scan('/time')).components['time-limit']);
  assert.ok((await scan('/lang')).components['language-switcher']);
  assert.equal((await scan('/plain')).components['language-switcher'], undefined);
});

test('animations: keyframes found, and whether the CSS has a prefers-reduced-motion rule', async () => {
  const a = (await scan('/anim')).components.animations;
  assert.deepEqual([a.keyframes >= 1, a.reducedMotionRule], [true, false]);
  assert.equal((await scan('/anim-rm')).components.animations.reducedMotionRule, true);
});

test('a style sheet from another domain cannot be read and is counted, so the report can warn about it', async () => {
  const other = await startSite({ '/s.css': { type: 'text/css', body: '.x{color:red}' } });
  const mine = await startSite({ '/p': (req, base) => page('Foreign css', `<link rel="stylesheet" href="${other.base}/s.css"><style>@keyframes k{to{opacity:0}}.a{animation:k 1s infinite}</style><p class="a">Hi</p>`) });
  try {
    const r = await scanInViewport(browser, `${mine.base}/p`, 'desktop');
    assert.equal(r.components.animations.unreadableSheets, 1);
    assert.equal(r.components.animations.reducedMotionRule, false);
  } finally {
    await mine.close();
    await other.close();
  }
});

const own = (r) => r.violations.find((v) => v.id === MENU_OUTSIDE_NAV);

test('own finding: a menu-like group of links outside nav is reported, with 1.3.1 as a possible failure', async () => {
  const r = await scan('/menu-header');
  assert.ok(own(r));
  assert.equal(own(r).impact, 'moderate');
  assert.deepEqual(own(r).tags, [], 'no WCAG criterion is confirmed');
  assert.deepEqual(own(r).relatedWcag, ['1.3.1'], 'there is a main landmark, so no 2.4.1');
  assert.equal(own(r).nodes.length, 1);
  assert.equal(own(await scan('/menu-nav')), undefined, 'inside nav: fine');
  assert.equal(own(await scan('/plain')), undefined, 'no menu: no finding');
  assert.equal(own(await scan('/related')), undefined, 'related posts and pagination are not a menu');
});

test('own finding: 2.4.1 is a possible failure only with no skip link and no landmarks', async () => {
  assert.deepEqual(own(await scan('/menu-bare')).relatedWcag, ['1.3.1', '2.4.1']);
  assert.deepEqual(own(await scan('/menu-skip')).relatedWcag, ['1.3.1'], 'a skip link is enough');
});
