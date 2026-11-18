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
  '/cookies-es': page('Cookies ES', '<a href="/x">Link</a><div style="position:fixed;bottom:0;left:0;right:0;background:#eee;padding:8px">Usamos cookies para mejorar tu experiencia. <button onclick="this.parentElement.remove()">Aceptar</button> <button>Rechazar</button> <button>Configurar</button></div>'),
  '/cookies-ca': page('Cookies CA', '<div style="position:fixed;top:0;left:0;right:0;background:#eee">Utilitzem galetes. <button onclick="this.parentElement.remove()">Accepta</button> <button>Només les necessàries</button></div><a href="/x">Link</a>'),
  '/cookies-it': page('Cookies IT', '<div role="dialog" aria-label="c" style="position:sticky;bottom:0;background:#eee">Questo sito usa i cookie. <button onclick="this.parentElement.remove()">Accetta tutto</button> <button>Rifiuta</button> <button>Impostazioni</button></div>'),
  '/cookies-divs': page('Cookies divs', '<div style="position:fixed;bottom:0;left:0;right:0;background:#eee">We use cookies. <div role="button" style="display:inline-block">Accept</div></div><a href="/x">Link</a>'),
  '/cookies-late': page('Cookies late', '<script>setTimeout(()=>{document.body.insertAdjacentHTML("beforeend","<div style=\\"position:fixed;bottom:0;left:0;right:0\\">We use cookies. <button>Accept</button></div>")},800)</script>'),
  '/cookies-stuck': page('Cookies stuck', '<div style="position:fixed;bottom:0;left:0;right:0;background:#eee">We use cookies. <button>Accept all</button></div>'),
  '/privacy-header': page('Privacy header', '<div style="position:fixed;top:0;left:0;right:0;background:#eee"><a href="/privacy">Privacy policy</a> <a href="/contact">Contact</a></div>'),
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

const banner = async (path) => (await scan(path)).components['cookie-banner'];

test('cookie banner of a known platform: which one and whether it covers the screen', async () => {
  const full = await banner('/cookies');
  assert.deepEqual([full.platform, full.covers, full.coverage], ['onetrust', true, 1]);
  const small = await banner('/cookies-small');
  assert.deepEqual([small.platform, small.covers], ['cookiebot', false]);
});

test('own cookie banner found by its signals, in Spanish, Catalan and Italian, and not a fixed header with a privacy link', async () => {
  for (const path of ['/cookies-es', '/cookies-ca', '/cookies-it', '/cookies-divs', '/cookies-stuck']) {
    assert.equal((await banner(path))?.platform, 'generic', path);
  }
  assert.equal((await banner('/cookies-late'))?.platform, 'generic', 'a banner that appears a moment after loading is found too');
  assert.equal(await banner('/privacy-header'), undefined, 'a fixed bar with a privacy link and no accept or reject buttons is not a banner');
  assert.equal(await banner('/plain'), undefined);
});

test('cookie banner with the keyboard: order of tabbing and closing', async () => {
  const es = await banner('/cookies-es');
  assert.deepEqual([es.reachableWithKeyboard, es.firstInTabOrder, es.closableWithKeyboard], [true, false, true], 'after a link; Aceptar removes it');
  assert.equal(es.tabsToReach, 2);
  const ca = await banner('/cookies-ca');
  assert.deepEqual([ca.firstInTabOrder, ca.closableWithKeyboard], [true, true], 'first thing to tab to');
  const it = await banner('/cookies-it');
  assert.equal(it.closableWithKeyboard, true);
  const divs = await banner('/cookies-divs');
  assert.deepEqual([divs.reachableWithKeyboard, divs.closableWithKeyboard], [false, false], 'a div with role button cannot be reached');
  const stuck = await banner('/cookies-stuck');
  assert.deepEqual([stuck.reachableWithKeyboard, stuck.firstInTabOrder, stuck.closableWithKeyboard], [true, true, false], 'Enter does nothing: it cannot be closed');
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
