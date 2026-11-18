import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdtemp, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startSite, page } from './helpers/site.js';
import { walkPage, detectTrap, classifyFocus } from '../src/assist/tabWalk.js';
import { reflowPage } from '../src/assist/reflow.js';
import { imageFlags, isGenericLink, analyseLists } from '../src/assist/lists.js';
import { createShots } from '../src/assist/shots.js';
import { scanInViewport } from '../src/scan/scanPage.js';

let browser, site;
const html = (head, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>T</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;font:16px sans-serif}${head}</style><body>${body}</body></html>`;
const routes = {
  '/trap': html('', `<a href="#a">Start</a><div id="trap"><button>One</button><button>Two</button><button>Three</button></div><a href="#z">After</a>
    <script>document.getElementById('trap').addEventListener('keydown', (e) => { if (e.key !== 'Tab') return; e.preventDefault(); const b = [...document.querySelectorAll('#trap button')]; const i = b.indexOf(document.activeElement); b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length].focus(); });</script>`),
  '/focus': html('a{display:inline-block;padding:8px;margin:8px} a.x, a.y{outline:none} a.ok:focus{outline:3px solid blue} a.bg:focus{background:yellow;outline:none}',
    '<a class="ok" href="#1">Visible outline</a><a class="x" href="#2">Hidden one</a><a class="bg" href="#3">Background change</a><a class="y" href="#4">Hidden two</a>'),
  '/static-cover': html('h1{height:100px;background:#ddd;margin:0} a{display:block;height:0;position:absolute;top:20px;left:20px}', '<h1>Title</h1><a href="#a"></a>'),
  '/covered': html('#hdr{position:fixed;top:0;left:0;right:0;height:100px;background:#333;color:#fff;z-index:10} a{position:absolute;left:20px}', '<div id="hdr">Header</div><a style="top:20px" href="#a">Under header</a><a style="top:300px" href="#b">Visible one</a>'),
  '/context': html('a{margin:8px}', '<a href="#a">One</a><a href="/other" onfocus="location.href=\'/other\'">Two</a><a href="#c">Three</a>'),
  '/other': html('', '<p>Other</p>'),
  '/calm': html('a{display:inline-block;padding:8px;margin:8px} a:focus{outline:3px solid #00f}', '<a href="#a">One</a><a href="#b">Two</a><a href="#c">Three</a>'),
  '/skip-ok': html('.s{position:absolute;left:-999px} .s:focus{left:0;background:#fff}', '<a class="s" href="#main">Skip to content</a><nav><a href="/a">A</a><a href="/b">B</a></nav><main id="main"><h1>T</h1><a href="/c">C</a></main>'),
  '/skip-missing': html('.s{position:absolute;left:-999px} .s:focus{left:0}', '<a class="s" href="#nope">Skip to content</a><nav><a href="/a">A</a></nav><main id="main"><h1>T</h1></main>'),
  '/skip-dead': html('.s{position:absolute;left:-999px} .s:focus{left:0}', '<a class="s" href="#main">Saltar al contenido</a><nav><a href="/a">A</a></nav><main id="main"><h1>T</h1><a href="/c">C</a></main><script>document.querySelector(".s").addEventListener("click", (e) => e.preventDefault())</script>'),
  '/skip-none': html('', '<nav><a href="/a">A</a><a href="/b">B</a></nav><main id="main"><h1>T</h1></main>'),
  '/wide': html('', '<main><h1>Wide</h1><div style="width:600px;background:#ccc">Too wide for a phone</div></main>'),
  '/narrow': html('', '<main><h1>Narrow</h1><p>Text that wraps without any problem at all on a small screen.</p></main>'),
  '/lists': html('', `<h2>Starts with h2</h2><h4>Jump</h4><h3></h3>
    <a href="/one">Read more</a> <a href="/two">Read more</a> <a href="/three">Contact us</a> <a href="/four">aquí</a>
    <img alt="IMG_2043.jpg" src="data:image/gif;base64,R0lGODlhEAAQAIAAAP8AAAAAACwAAAAAEAAQAAACDIyPqcvtD6OctNqLBQA7">
    <img alt="A red square" width="16" height="16" src="data:image/gif;base64,R0lGODlhEAAQAIAAAP8AAAAAACwAAAAAEAAQAAACDIyPqcvtD6OctNqLBQA7">
    <img width="16" height="16" src="data:image/gif;base64,R0lGODlhEAAQAIAAAP8AAAAAACwAAAAAEAAQAAACDIyPqcvtD6OctNqLBQA7">`),
};

before(async () => { browser = await chromium.launch(); site = await startSite(routes); });
after(async () => { await browser.close(); await site.close(); });

const walk = (p, opts) => walkPage(browser, site.base + p, { maxPresses: 60, ...opts });

test('a calm page is walked with Tab and returns to the start with no signs', async () => {
  const w = await walk('/calm');
  assert.equal(w.status, 'done');
  assert.deepEqual(w.sequence.map((s) => s.text), ['One', 'Two', 'Three']);
  assert.equal(w.returned, true);
  assert.equal(w.trap, null);
  assert.deepEqual([w.invisible.length, w.covered.length, w.contextChange], [0, 0, null]);
});

test('keyboard trap: the focus goes round a small group', async () => {
  const w = await walk('/trap');
  assert.equal(w.trap?.kind, 'trap');
  assert.equal(w.trap.members.length, 3);
  assert.ok(w.presses < 30, 'it stops once it sees the cycle');
});

test('detectTrap: a normal walk, a cycle that includes the first element, a modal and an iframe', () => {
  assert.equal(detectTrap([1, 2, 3, 4, 5], { firstId: 1 }), null);
  assert.equal(detectTrap([1, 2, 3, 2, 3, 2, 3], { firstId: 1 })?.kind, 'trap', 'goes round 2 and 3 forever');
  assert.equal(detectTrap([1, 2, 3, 1, 2, 3, 1, 2, 3], { firstId: 1 }), null, 'includes the first element: it is just the page');
  assert.equal(detectTrap([1, 2, 3, 2, 3, 2, 3], { firstId: 1, inModal: new Set([2, 3]) })?.kind, 'modal');
  assert.equal(detectTrap([1, ...Array(30).fill(2)], { firstId: 1 })?.kind, 'iframe');
  assert.equal(detectTrap([1, 2, 2, 2, 3], { firstId: 1 }), null);
});

test('invisible focus: outline none without anything else is flagged; a visible outline or a background change is not', async () => {
  const w = await walk('/focus');
  assert.deepEqual(w.invisible.map((e) => e.text), ['Hidden one', 'Hidden two']);
  assert.ok(w.invisible.every((e) => e.changedPixels === 0));
  assert.equal(w.inconclusive, 0);
  assert.equal(w.tested, 4);
});

test('classifyFocus: visible, invisible, weak (style changed but no pixels), noisy, not keyboard focus', () => {
  const base = { area: 2000, focusVisible: true };
  assert.equal(classifyFocus({ ...base, diff: { changed: 300 }, noise: null, styleChanged: true }).status, 'visible');
  assert.equal(classifyFocus({ ...base, diff: { changed: 0 }, noise: { changed: 0 }, styleChanged: false }).status, 'invisible');
  assert.equal(classifyFocus({ ...base, diff: { changed: 0 }, noise: { changed: 0 }, styleChanged: true }).status, 'weak');
  assert.equal(classifyFocus({ ...base, diff: { changed: 2 }, noise: { changed: 40 }, styleChanged: false }).reason, 'noise');
  assert.equal(classifyFocus({ ...base, focusVisible: false, diff: { changed: 0 } }).reason, 'not-focus-visible');
  assert.equal(classifyFocus({ ...base, diff: null }).reason, 'size');
});

test('focus hidden behind a fixed header (2.4.11)', async () => {
  const sc = await walk('/static-cover');
  assert.equal(sc.covered.length, 0);
  const w = await walk('/covered');
  assert.deepEqual(w.covered.map((e) => e.text), ['Under header']);
  assert.match(w.covered[0].by, /#hdr/);
});

test('change of context: the page navigates just by receiving focus', async () => {
  const w = await walk('/context');
  assert.ok(w.contextChange, 'detected');
  assert.match(w.contextChange.to, /\/other$/);
  assert.equal(w.contextChange.newWindow, false);
});

test('skip link: works, target missing, does nothing, and none', async () => {
  assert.equal((await walk('/skip-ok')).skip.status, 'ok');
  assert.equal((await walk('/skip-missing')).skip.status, 'target-missing');
  assert.equal((await walk('/skip-dead')).skip.status, 'not-working');
  const none = (await walk('/skip-none')).skip;
  assert.equal(none.status, 'none');
  assert.equal(none.landmarks, true, 'it has a main landmark: useful for the person to decide');
});

test('evidence of invisible focus is saved as screenshots, inside the folder and only for the signs', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lhmh-assist-'));
  const shots = createShots({ dir });
  const w = await walk('/focus', { shots });
  assert.equal(w.invisible.length, 2);
  const files = await readdir(path.join(dir, 'screenshots'));
  assert.equal(files.length, 4, 'two images (with and without focus) for each of the two signs, none for the rest');
  assert.ok(w.invisible[0].screenshots.withFocus.startsWith('screenshots/'));
});

test('screenshots have a limit', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lhmh-assist-'));
  const shots = createShots({ dir, cap: 3 });
  const names = [];
  for (let i = 0; i < 5; i++) names.push(await shots.save(`s${i}.jpg`, Buffer.from('x')));
  assert.deepEqual(names.map(Boolean), [true, true, true, false, false]);
  assert.equal(shots.state.skippedShots, 2);
});

test('reflow at 320 px: horizontal scroll and the element that sticks out, with a screenshot', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lhmh-assist-'));
  const shots = createShots({ dir });
  const wide = await reflowPage(browser, site.base + '/wide', { shots });
  assert.equal(wide.status, 'signs');
  assert.equal(wide.horizontalScroll, true);
  assert.equal(wide.offenders[0].tag, 'div');
  assert.ok(wide.offenders[0].overshoot >= 280, `sticks out by ${wide.offenders[0].overshoot} px`);
  assert.ok(wide.screenshot.startsWith('screenshots/reflow-'));
  const narrow = await reflowPage(browser, site.base + '/narrow', { shots });
  assert.equal(narrow.status, 'no-signs');
  assert.deepEqual([narrow.horizontalScroll, narrow.offenders.length], [false, 0]);
});

test('reflow: a page that does not load is "unable", not "no signs"', async () => {
  const r = await reflowPage(browser, site.base + '/missing-page');
  assert.equal(r.status, 'unable');
});

test('image signs: missing alt, file name, generic word, too long, same as the link or the caption; empty alt is fine', () => {
  assert.deepEqual(imageFlags({ alt: null }), ['missing']);
  assert.deepEqual(imageFlags({ alt: null, decorative: true }), []);
  assert.deepEqual(imageFlags({ alt: '' }), []);
  assert.deepEqual(imageFlags({ alt: 'IMG_2043.jpg' }), ['filename']);
  assert.deepEqual(imageFlags({ alt: 'photo' }), ['generic']);
  assert.deepEqual(imageFlags({ alt: 'Imagen de un gato' }), ['generic']);
  assert.deepEqual(imageFlags({ alt: 'x'.repeat(130) }), ['long']);
  assert.deepEqual(imageFlags({ alt: 'Our rooms', linkText: 'our  rooms' }), ['duplicate']);
  assert.deepEqual(imageFlags({ alt: 'A red square on a white wall' }), []);
});

test('generic link texts in Spanish, English, Catalan and Italian', () => {
  for (const t of ['Leer más', 'aquí', 'Click here', 'Read more...', 'llegir més', 'Scopri di più', 'clic', 'Más información »']) assert.ok(isGenericLink(t), t);
  for (const t of ['Contact us', 'Habitaciones', 'Download the 2024 report', 'Reservar una habitación']) assert.ok(!isGenericLink(t), t);
});

test('lists: same text going to different places, headings that jump a level, empty and page without h1', () => {
  const l = analyseLists({
    images: [{ alt: null }, { alt: 'ok' }],
    links: [{ text: 'Read more', href: 'https://e.test/a' }, { text: 'read  more', href: 'https://e.test/b' }, { text: 'Rooms', href: 'https://e.test/r' }, { text: 'Rooms', href: 'https://e.test/r#top' }, { text: '', href: 'https://e.test/x' }],
    headings: [{ level: 2, text: 'Start', empty: false }, { level: 4, text: 'Jump', empty: false }, { level: 3, text: '', empty: true }],
  });
  assert.deepEqual([l.counts.imagesFlagged, l.counts.linksGeneric, l.counts.linksAmbiguous, l.counts.linksEmpty], [1, 2, 2, 1], 'the two "Rooms" go to the same place (an anchor does not count)');
  assert.deepEqual([l.counts.headingsSkipped, l.counts.headingsEmpty, l.outline.noH1, l.outline.firstIsNotH1], [1, 1, true, true]);
  assert.equal(analyseLists({ images: [], links: [], headings: [] }).outline.noH1, true, 'no headings at all: no h1');
});

test('lists extracted from a real page, with thumbnails saved once', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lhmh-assist-'));
  const shots = createShots({ dir });
  const r = await scanInViewport(browser, site.base + '/lists', 'desktop', { extractLists: true, shots });
  const l = r.lists;
  assert.deepEqual([l.counts.links, l.counts.linksGeneric, l.counts.linksAmbiguous], [4, 3, 2], 'two "Read more" to different places, and "aquí"');
  assert.deepEqual([l.counts.headings, l.counts.headingsSkipped, l.counts.headingsEmpty], [3, 1, 1]);
  assert.equal(l.outline.noH1, true);
  assert.deepEqual(l.images.map((i) => i.flags), [['filename'], [], ['missing']]);
  const thumbs = await readdir(path.join(dir, 'images'));
  assert.equal(thumbs.length, 1, 'the three images share one source: one thumbnail');
  assert.ok(l.images[0].thumb.startsWith('images/'));
});
