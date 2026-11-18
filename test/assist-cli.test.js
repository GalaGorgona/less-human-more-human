import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSite } from './helpers/site.js';

const CLI = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
let site;
const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Assist</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0} a{display:inline-block;padding:8px} a.x{outline:none}</style>
<body><main><h1>Assist</h1><a class="x" href="#a">Hidden focus</a> <a href="/two">Read more</a> <a href="/three">Read more</a>
<div style="width:700px;background:#ddd">Too wide</div></main></body></html>`;
before(async () => { site = await startSite({ '/p': PAGE }); });
after(() => site.close());

const cli = (...args) => new Promise((resolve) => execFile(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'en_US.UTF-8' } }, (err, stdout, stderr) => resolve({ status: err ? err.code : 0, stdout, stderr })));

test('full mode runs the assisted checks, saves evidence and never says that something passes', async () => {
  const out = await mkdtemp(path.join(os.tmpdir(), 'lhmh-'));
  const r = await cli(`${site.base}/p`, '--page', '--viewport', 'desktop', '--out', out);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Assisted checks: walking 1 pages with Tab/);
  assert.match(r.stdout, /Assisted checks \(the tool gathers evidence/);
  assert.match(r.stdout, /Reflow at 320 px\?|Narrow window \(320 px\): Signs of failure \(1 of 1 pages\)/);
  assert.match(r.stdout, /Visible focus: Signs of failure \(1 elements without visible focus, 0 hidden under fixed content\)/);
  assert.match(r.stdout, /Links out of context: Signs of failure \(2 generic/);
  assert.doesNotMatch(r.stdout, /Cumple|Pass(es|ed)?\b/);
  const f = JSON.parse(await readFile(path.join(out, 'findings.json'), 'utf8'));
  assert.equal(f.depth, 'full');
  const verdicts = f.manual.checks.filter((c) => c.assist).map((c) => c.assist.verdict);
  assert.ok(verdicts.length >= 9, 'the nine assisted checks');
  assert.ok(verdicts.every((v) => ['signs', 'no-signs', 'unable'].includes(v)), 'only signs, no signs or unable');
  const shots = await readdir(path.join(out, 'screenshots'));
  assert.ok(shots.some((s) => s.startsWith('reflow-')) && shots.some((s) => s.includes('-with.png')));
  const lists = JSON.parse(await readFile(path.join(out, 'review-lists.json'), 'utf8'));
  assert.equal(Object.values(lists)[0].counts.linksGeneric, 2);
  const raw = await readFile(path.join(out, 'raw-results.json'), 'utf8');
  assert.doesNotMatch(raw, /"linksGeneric"/, 'the lists are not repeated in the raw results');
});

test('assisted checks lower the estimated minutes', async () => {
  const out = await mkdtemp(path.join(os.tmpdir(), 'lhmh-'));
  await cli(`${site.base}/p`, '--page', '--viewport', 'desktop', '--out', out);
  const f = JSON.parse(await readFile(path.join(out, 'findings.json'), 'utf8'));
  const by = (id) => f.manual.checks.find((c) => c.id === id);
  assert.equal(by('alt-quality').minutes, 6, '10 min before');
  assert.equal(by('link-purpose').minutes, 4);
  assert.equal(by('reflow-320').minutes, 2, 'one page, 2 min per page');
});

test('quick mode says so clearly and lists only the essential checks', async () => {
  const out = await mkdtemp(path.join(os.tmpdir(), 'lhmh-'));
  const r = await cli(`${site.base}/p`, '--page', '--viewport', 'desktop', '--depth', 'quick', '--out', out);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /QUICK MODE: only the essential manual checks/);
  assert.match(r.stdout, /QUICK MODE: this list has only the \d+ essential checks \(\d+ left out\)/);
  const f = JSON.parse(await readFile(path.join(out, 'findings.json'), 'utf8'));
  assert.equal(f.depth, 'quick');
  assert.ok(f.manual.omitted > 10);
  const groups = new Set(f.manual.checks.map((c) => c.group));
  assert.deepEqual([...groups].sort(), ['content', 'keyboard', 'zoom']);
  assert.ok(f.manual.checks.some((c) => c.id === 'alt-quality'));
});

test('a wrong depth is rejected, with the message in Spanish', async () => {
  const r = await cli(`${site.base}/p`, '--page', '--depth', 'deep', '--lang', 'es');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Profundidad no válida "deep"/);
});
