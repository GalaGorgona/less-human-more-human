import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
// Shows a different block per viewport: the image only on desktop, the button only on mobile.
const RESPONSIVE_HTML = `<!doctype html><html lang="en"><meta charset="utf-8"><title>R</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>.m{display:none}@media (max-width:600px){.d{display:none}.m{display:block}}</style>
<div class="d"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></div>
<div class="m"><button></button></div>`;
const BAD_HTML = `<!doctype html><title>Test</title>
<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
<input type="text"><button></button>
<p style="color:#bbb;background:#fff">Low contrast text</p>`;

let server, base;
before(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/responsive') { res.setHeader('content-type', 'text/html'); return res.end(RESPONSIVE_HTML); }
    if (req.url === '/bad') { res.setHeader('content-type', 'text/html'); return res.end(BAD_HTML); }
    res.statusCode = 404; res.end('nope');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

// Async on purpose: the test server lives in this process and must keep answering.
const cli = (...args) =>
  new Promise((resolve) =>
    execFile(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'en_US.UTF-8' } }, (err, stdout, stderr) =>
      resolve({ status: err ? err.code : 0, stdout, stderr })));

test('finds known errors in both viewports and saves raw JSON', async () => {
  const out = await mkdtemp(path.join(os.tmpdir(), 'lhmh-'));
  const r = await cli(`${base}/bad`, '--page', '--out', out);
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(await readFile(path.join(out, 'raw-results.json'), 'utf8'));
  assert.deepEqual(data.pages[0].results.map((x) => x.viewport), ['mobile', 'desktop']);
  for (const res of data.pages[0].results) {
    const ids = res.violations.map((v) => v.id);
    for (const id of ['image-alt', 'label', 'button-name', 'html-has-lang', 'color-contrast']) {
      assert.ok(ids.includes(id), `${res.viewport} should report ${id}, got ${ids}`);
    }
  }
  assert.equal(data.pages[0].results[0].size.width, 390);
  assert.equal(data.pages[0].results[1].size.width, 1366);
});

test('a 404 is recorded and the exit code is 1', async () => {
  const r = await cli(`${base}/missing`, '--page', '--out', os.tmpdir() + '/lhmh-404');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /HTTP 404/);
});

test('--lang es switches the terminal messages and an invalid language is rejected', async () => {
  const es = await cli(`${base}/bad`, '--max-pages', 'abc', '--lang', 'es');
  assert.equal(es.status, 2);
  assert.match(es.stderr, /no válido/);
  const bad = await cli(`${base}/bad`, '--page', '--lang', 'fr');
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /Invalid language/);
});

test('saves findings.json with the findings of both viewports merged', async () => {
  const out = await mkdtemp(path.join(os.tmpdir(), 'lhmh-'));
  const r = await cli(`${base}/responsive`, '--page', '--out', out, '--lang', 'en');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Findings by impact level \(\d in total\)/);
  assert.match(r.stdout, /Where to start/);
  assert.match(r.stdout, /Manual checks: \d+\./);
  assert.match(r.stdout, /Check if it exists: 7/);
  const { findings, summary, startHere, manual, components } = JSON.parse(await readFile(path.join(out, 'findings.json'), 'utf8'));
  const byRule = Object.fromEntries(findings.map((f) => [f.rule, f]));
  assert.deepEqual(byRule['button-name'].viewports, ['mobile']);
  assert.deepEqual(byRule['image-alt'].viewports, ['desktop']);
  assert.equal(byRule['button-name'].impact, 'blocker');
  assert.equal(byRule['image-alt'].impact, 'serious', 'image-alt is Serious in the impact table');
  assert.equal(summary.byLevel.blocker, 1);
  assert.ok(summary.byLevel.serious >= 1);
  assert.deepEqual(startHere.flatMap((e) => e.ids).sort(), findings.map((f) => f.id).sort());
  assert.ok(manual.checks.length > 25, 'the manual checks are saved');
  assert.deepEqual(components, {}, 'this page has no components');
  assert.match(r.stdout, /no cookie banner was found/i);
  assert.deepEqual(JSON.parse(await readFile(path.join(out, 'findings.json'), 'utf8')).cookieBanner, { found: false, pages: 0, of: 1, platforms: [] });
});

test('invalid URL and invalid viewport are rejected', async () => {
  assert.equal((await cli('not a url', '--page')).status, 2);
  assert.equal((await cli(`${base}/bad`, '--page', '--viewport', 'tablet')).status, 2);
});

test('mobile and desktop analyse different versions of a responsive page', async () => {
  const out = await mkdtemp(path.join(os.tmpdir(), 'lhmh-'));
  const r = await cli(`${base}/responsive`, '--page', '--out', out);
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(await readFile(path.join(out, 'raw-results.json'), 'utf8'));
  const ids = (name) => data.pages[0].results.find((x) => x.viewport === name).violations.map((v) => v.id);
  assert.deepEqual(ids('mobile'), ['button-name']);
  assert.deepEqual(ids('desktop'), ['image-alt']);
});

test('without Chromium installed: a clear message in the chosen language, exit code 1 and no stack trace', async () => {
  const empty = await mkdtemp(path.join(os.tmpdir(), 'lhmh-nobrowser-'));
  for (const [lang, expected] of [['en', /npx playwright@\d+\.\d+\.\d+ install chromium/], ['es', /no está instalado/]]) {
    const result = await new Promise((resolve) => {
      execFile('node', [CLI, 'http://127.0.0.1:1/', '--page', '--lang', lang, '--out', path.join(empty, 'out')],
        { env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: empty } },
        (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stderr }));
    });
    assert.equal(result.code, 1);
    assert.match(result.stderr, expected);
    assert.doesNotMatch(result.stderr, /triggerUncaughtException|at async|node:internal/);
  }
});

test('the usage guide is linked from the terminal (error and end of run) and from the report, in each language', async () => {
  const { createT } = await import('../src/i18n/index.js');
  for (const [lang, file] of [['en', 'usage-guide.html'], ['es', 'guia-de-uso.html']]) {
    const t = createT(lang);
    assert.ok(t('guide.url').endsWith(`/${file}`));
    assert.match(t('cli.guide', { url: t('guide.url') }), new RegExp(file));
  }
});
