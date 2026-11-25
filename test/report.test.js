import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { startSite, page } from './helpers/site.js';
import { analyse } from '../src/analyze/analyse.js';
import { createT } from '../src/i18n/index.js';
import { buildReportHtml, collectImagePaths, loadImages, FOOTER_TEXT, REPO_URL } from '../src/report/html.js';

const CLI = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
const run = (...args) => new Promise((resolve) => execFile(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'en_US.UTF-8' } }, (err, stdout, stderr) => resolve({ status: err ? err.code : 0, stdout, stderr })));

const MENU = '<ul class="menu"><li><a href="/a">One</a></li><li><a href="/b">Two</a></li><li><a href="/c">Three</a></li></ul>';
const BAD = page('Bad', `${MENU}<a href="/a"><i></i></a><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><form><input type="text" name="q"><button>Send</button></form>`);
let site; let out; let data; let html; let htmlEs;
const dir = (name) => path.join(out, name);

before(async () => {
  site = await startSite({ '/': BAD, '/a': BAD, '/b': page('B'), '/c': page('C') });
  out = await mkdtemp(path.join(os.tmpdir(), 'lhmh-report-'));
  const r = await run(site.base, '--max-pages', '4', '--viewport', 'desktop', '--lang', 'en', '--out', out);
  assert.ok(r.status === 0, r.stderr);
  assert.match(r.stdout, /report\.html/);
  html = await readFile(dir('report.html'), 'utf8');
  data = JSON.parse(await readFile(dir('raw-results.json'), 'utf8'));
  const analysis = analyse(data);
  htmlEs = buildReportHtml(data, analysis, createT('es'), { images: (await loadImages(out, collectImagePaths(analysis))).map });
  await writeFile(dir('report-es.html'), htmlEs);
});
after(() => site?.close());

test('report.html is one file with the required metadata and footer', () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta name="generator" content="Less Human, More Human \(Gorgona Studio\)">/);
  const plainFooter = html.match(/<footer class="pie">[\s\S]*?<\/footer>/)[0].replace(/<[^>]+>/g, '');
  assert.ok(plainFooter.includes(`${FOOTER_TEXT}.`));
  assert.ok(html.includes(`<a class="cta-repo" href="${REPO_URL}">`));
  assert.match(html, /<footer class="pie">/);
  assert.match(htmlEs, /<html lang="es">/);
  assert.ok(htmlEs.replace(/<[^>]+>/g, '').includes(FOOTER_TEXT), 'footer sentence is not translated');
});

test('no external dependencies: no linked scripts, styles, images or fonts', () => {
  for (const doc of [html, htmlEs]) {
    assert.ok(!/<script[^>]+src=/i.test(doc));
    assert.ok(!/<link[^>]+rel=["']?(stylesheet|preload|icon)/i.test(doc));
    assert.ok(!/@import|url\(\s*["']?https?:/i.test(doc));
    assert.ok(!/<img[^>]+src="https?:/i.test(doc));
  }
});

test('the nine sections come in order, each with a heading and a link in the navigation', () => {
  const ids = ['resumen', 'empezar', 'hallazgos', 'mas-alla', 'manuales', 'matriz', 'no-auditado', 'peso', 'metodologia'];
  let last = -1;
  for (const id of ids) {
    const at = html.indexOf(`<section class="bloque" id="${id}" aria-labelledby="h-${id}">`);
    assert.ok(at > last, `${id} out of order`);
    last = at;
    assert.ok(html.includes(`<h2 id="h-${id}">`), id);
    assert.ok(html.includes(`<a href="#${id}">`), `nav link ${id}`);
  }
  const page = html.replace(/<script type="text\/html"[\s\S]*?<\/script>/, '');
  assert.equal((page.match(/<h1[ >]/g) ?? []).length, 1);
});

test('the limits notice, the matrix with 55 criteria and the "audit incomplete" note are in the report', () => {
  assert.match(html, /Automatic analysis detects only part of the accessibility problems/);
  assert.equal((html.match(/<select[^>]+data-criterion="/g) ?? []).length, 55);
  assert.match(html, /Audit incomplete/);
  assert.ok(!/(complies with|conforms to|meets WCAG)/i.test(html.replace(/never|not a statement/gi, '')), 'no compliance claim');
});

test('findings carry what, who, where and how to fix, with a code example when there is one', () => {
  assert.match(html, /<h3 class="grupo">/);
  assert.match(html, /<h4 id="f-1-t">/);
  assert.match(html, /<h5>How to fix it<\/h5>/);
  assert.match(html, /class="antes-despues"/);
  assert.match(html, /<h5>Examples of affected elements/);
  assert.match(html, /<details><summary>Show the remaining/);
  assert.match(html, /<strong>/);
});

test('checkbox state, verdicts and the final mode are wired up', () => {
  assert.equal((html.match(/<input type="checkbox" data-check="/g) ?? []).length, data ? analyse(data).manual.checks.length : 0);
  assert.match(html, /id="solo-indicios"/);
  assert.match(html, /<details class="checklist"/);
  assert.doesNotMatch(html, /about \d+ min/);
  assert.match(html, /does not replace the judgement of an accessibility consultant/);
  assert.match(html, /id="exportar"/);
  assert.match(html, /id="importar"/);
  assert.match(html, /id="version-final"/);
  assert.match(html, /try \{/);
});

test('both reports pass their own audit with axe, in light and dark mode, on desktop and mobile', async () => {
  const browser = await chromium.launch();
  try {
    for (const file of ['report.html', 'report-es.html']) {
      for (const scheme of ['light', 'dark']) {
        for (const [width, height] of [[1366, 768], [390, 844]]) {
          const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme });
          const p = await context.newPage();
          const requests = [];
          p.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) requests.push(r.url()); });
          await p.goto(`file://${dir(file)}`);
          const result = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
          assert.deepEqual(result.violations.map((v) => `${v.id}: ${v.nodes[0].target}`), [], `${file} ${scheme} ${width}`);
          assert.deepEqual(requests, [], 'the report makes no network request');
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
});

test('in the browser: verdicts update the counts, are saved, exported, imported, and the final mode hides the controls', async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ acceptDownloads: true });
    const p = await context.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`file://${dir('report.html')}`);
    const count = (v) => p.locator(`[data-count="${v}"]`).first().innerText().then(Number);
    const pending = await count('pending');
    assert.ok(pending > 0);
    assert.equal(await p.locator('[data-incomplete]').isVisible(), true);

    await p.selectOption('select[data-criterion="1.4.4"]', 'pass');
    assert.equal(await count('pass'), 1);
    assert.equal(await p.locator('[data-chip="1.4.4"]').innerText(), '✓\nMeets');
    await p.fill('input[data-note="1.4.4"]', 'Checked by hand');
    await p.locator('input[data-check]').first().check();

    // Saved in this browser: a reload keeps the work.
    await p.reload();
    assert.equal(await p.locator('select[data-criterion="1.4.4"]').inputValue(), 'pass');
    assert.equal(await p.locator('input[data-note="1.4.4"]').inputValue(), 'Checked by hand');
    assert.equal(await p.locator('input[data-check]').first().isChecked(), true);

    // Export, wipe and import again (another browser).
    const [download] = await Promise.all([p.waitForEvent('download'), p.click('#exportar')]);
    const file = path.join(out, 'verdicts.json');
    await download.saveAs(file);
    const exported = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(exported.tool, 'less-human-more-human');
    assert.equal(exported.verdicts['1.4.4'].verdict, 'pass');
    const fresh = await (await browser.newContext()).newPage();
    await fresh.goto(`file://${dir('report.html')}`);
    assert.equal(await fresh.locator('select[data-criterion="1.4.4"]').inputValue(), 'pending');
    await fresh.setInputFiles('#importar', file);
    await fresh.waitForFunction(() => document.querySelector('#io-status').textContent.length > 0);
    assert.equal(await fresh.locator('select[data-criterion="1.4.4"]').inputValue(), 'pass');
    await fresh.setInputFiles('#importar', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"nope":1}') });
    await fresh.waitForFunction(() => /could not be imported/.test(document.querySelector('#io-status').textContent));

    // Final version: edit controls are hidden, notes stay as text.
    await p.check('#version-final');
    assert.equal(await p.locator('select[data-criterion="1.4.4"]').isVisible(), false);
    assert.equal(await p.locator('[data-note-text="1.4.4"]').innerText(), 'Checked by hand');

    // Internal links scroll to their section even when the hash does not navigate.
    await p.click('nav.secciones a[href="#matriz"]');
    const top = await p.locator('#matriz').evaluate((el) => el.getBoundingClientRect().top);
    assert.ok(top >= 0 && top < 200, `matrix at ${top}`);

    // Filter: only checks with signs.
    const total = await p.locator('.comprobacion').count();
    if (!(await p.locator('#solo-indicios').isDisabled())) {
      await p.check('#solo-indicios');
      assert.ok((await p.locator('.comprobacion:visible').count()) < total);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('summary.html: the preliminary summary is written on every run and calls pending criteria "to review by hand"', async () => {
  const summary = await readFile(dir('summary.html'), 'utf8');
  assert.match(summary, /Preliminary summary/);
  assert.match(summary, /Summary generated automatically: no person has reviewed it yet\./);
  assert.match(summary, /To review by hand/);
  assert.match(summary, /Analysis carried out on/);
  assert.doesNotMatch(summary, /Audit signed by|Summary exported on/);
  assert.doesNotMatch(summary, /Cumple|\bMeets\b|compliance score/);
  assert.match(summary, /<meta name="generator"/);
});

test('summary.html and the reviewed summary exported from the report pass the audit; --auditor only shows in the reviewed one', async () => {
  const analysis = analyse(data);
  const withAuditor = buildReportHtml(data, analysis, createT('en'), { auditor: 'Ana Pérez' });
  await writeFile(dir('report-auditor.html'), withAuditor);
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ acceptDownloads: true });
    const p = await context.newPage();
    await p.goto(`file://${dir('report-auditor.html')}`);
    await p.selectOption('select[data-criterion="1.4.4"]', 'pass');
    const [download] = await Promise.all([p.waitForEvent('download'), p.click('#exportar-resumen')]);
    assert.equal(download.suggestedFilename(), 'summary.html');
    const file = dir('summary-final.html');
    await download.saveAs(file);
    const reviewed = await readFile(file, 'utf8');
    assert.match(reviewed, /Reviewed summary/);
    assert.match(reviewed, /Audit signed by[\s\S]*Ana Pérez/);
    assert.match(reviewed, /Summary exported on/);
    assert.doesNotMatch(reviewed, /__EXPORTED__|BASE_CSS|Summary generated automatically/);
    assert.match(reviewed, /@font-face/, 'the summary carries the report styles');
    // No auditor: the line is not there.
    const plain = await context.newPage();
    await plain.goto(`file://${dir('report.html')}`);
    const [d2] = await Promise.all([plain.waitForEvent('download'), plain.click('#exportar-resumen')]);
    const file2 = dir('summary-final-noauditor.html');
    await d2.saveAs(file2);
    assert.doesNotMatch(await readFile(file2, 'utf8'), /Audit signed by/);
    // The counts follow the verdicts.
    const view = await context.newPage();
    await view.goto(`file://${file}`);
    assert.equal(await view.locator('[data-count="pass"]').innerText(), '1');
    for (const f of [dir('summary.html'), file]) {
      for (const scheme of ['light', 'dark']) {
        for (const [width, height] of [[1366, 768], [390, 844]]) {
          const c = await browser.newContext({ viewport: { width, height }, colorScheme: scheme });
          const pg = await c.newPage();
          await pg.goto(`file://${f}`);
          const result = await new AxeBuilder({ page: pg }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
          assert.deepEqual(result.violations.map((v) => `${v.id}: ${v.nodes[0].target}`), [], `${path.basename(f)} ${scheme} ${width}`);
          await c.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
});

test('images stay in the folder when they are too big to embed', async () => {
  const analysis = analyse(data);
  const paths = collectImagePaths(analysis);
  const embedded = await loadImages(out, paths);
  assert.equal(embedded.embedded, true);
  if (paths.length) assert.ok([...embedded.map.values()].every((v) => v.startsWith('data:')));
  const tooBig = await loadImages(out, paths, 1);
  assert.equal(tooBig.embedded, paths.length === 0);
  if (paths.length) assert.ok([...tooBig.map.values()].every((v) => /^(screenshots|images)\//.test(v)));
});

test('in the browser: every check has a proposal, "Confirm" and "Change" reach the matrix, and review mode works with the keyboard', async () => {
  const browser = await chromium.launch();
  try {
    const p = await (await browser.newContext()).newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`file://${dir('report.html')}`);
    const total = await p.locator('article.comprobacion').count();
    assert.equal(await p.locator('.propuesta').count(), total);
    assert.equal(await p.locator('.propuesta .prop').filter({ hasText: /^Meets$/ }).count(), 0, 'the tool never proposes "Meets"');

    // Change: a check nobody could automate, set to "does not meet", fails its criteria; clearing it goes back.
    const review = p.locator('article[data-check-id="kb-focus-order"]');
    await review.locator('button[data-change]').click();
    await review.locator('input[data-decision][value="fail"]').check();
    assert.equal(await p.locator('select[data-criterion="1.3.2"]').inputValue(), 'fail');
    assert.match(await review.locator('[data-decision-text]').innerText(), /Decided: Does not meet/);
    assert.equal(await review.locator('input[data-check]').isChecked(), true, 'deciding ticks the title checkbox of the check');
    assert.equal(await review.locator('[data-decision-text].decidido .tick').count(), 1);
    assert.equal(await p.locator('[data-done-for="1.3.2"][data-done="true"]').count(), 0, 'verdict from a decision, note field not visited: no tick yet');
    await p.focus('input[data-note="1.3.2"]');
    assert.equal(await p.locator('[data-done-for="1.3.2"][data-done="true"]').count(), 1, 'keyboard: reaching the note field is enough, no note needed');
    // Pointer: choosing a verdict in the select ticks the criterion without a note.
    await p.locator('select[data-criterion="2.1.1"]').dispatchEvent('pointerdown');
    await p.selectOption('select[data-criterion="2.1.1"]', 'pass');
    assert.equal(await p.locator('[data-done-for="2.1.1"][data-done="true"]').count(), 1, 'pointer: picking a verdict ticks it');
    await review.locator('input[data-decision][value="pending"]').check();
    assert.equal(await p.locator('select[data-criterion="1.3.2"]').inputValue(), 'pending');

    // Each check links to its criteria in the matrix and shows the verdict they have now; the switch turns the carry-over off.
    const link = review.locator('a[data-crit="1.3.2"]');
    assert.equal(await link.getAttribute('href'), '#m-1-3-2');
    assert.equal(await p.locator('#m-1-3-2').count(), 1, 'the matrix row has the id the link points to');
    await review.locator('input[data-decision][value="fail"]').check();
    assert.match(await link.innerText(), /1\.3\.2 · Does not meet/);
    await p.uncheck('#pasar-matriz');
    assert.equal(await p.locator('select[data-criterion="1.3.2"]').inputValue(), 'pending', 'switch off: the matrix keeps its own verdict');
    await p.check('#pasar-matriz');
    assert.equal(await p.locator('select[data-criterion="1.3.2"]').inputValue(), 'fail');
    await review.locator('input[data-decision][value="pending"]').check();

    // Confirm: a "no signs" proposal becomes "meets" only when the person confirms it, and only if every check of the criterion is decided.
    const noSigns = p.locator('article:has(.propuesta[data-proposal="no-signs"])').first();
    if (await noSigns.count()) {
      await p.locator('#sin-indicios > summary').click();
      await noSigns.locator('button[data-confirm]').click();
      assert.match(await noSigns.locator('[data-decision-text]').innerText(), /Decided: Meets/);
    }

    // Review mode: a dialog, one check at a time, shortcuts, progress, Escape.
    await p.click('#iniciar-revision');
    assert.equal(await p.locator('dialog#revision').evaluate((d) => d.open), true);
    assert.match(await p.locator('#rev-contador').innerText(), /^Check \d+ of \d+$/);
    const first = await p.locator('#rev-decision-t').innerText();
    await p.keyboard.press('s');
    assert.notEqual(await p.locator('#rev-decision-t').innerText(), first);
    assert.equal(await p.locator('#rev-barra').evaluate((b) => b.value), Number((await p.locator('#rev-contador').innerText()).match(/^Check (\d+)/)[1]), 'the bar follows the position');
    await p.keyboard.press('k');
    assert.equal(await p.locator('#rev-decision-t').innerText(), first);
    assert.match(await p.locator('#rev-hechas').innerText(), /^\d+ of \d+ decided$/);
    await p.keyboard.press('v');
    assert.equal(await p.evaluate(() => document.activeElement.matches('#rev-decision input[data-decision]')), true, 'V moves to the decision');
    // Accessibility of the dialog while it is open.
    const results = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    assert.deepEqual(results.violations.map((v) => v.id), []);
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('dialog#revision').evaluate((d) => d.open), false);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('in the browser: findings are split into severity tabs, and review mode can be completed with the keyboard alone', async () => {
  const browser = await chromium.launch();
  try {
    const p = await (await browser.newContext()).newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`file://${dir('report.html')}`);

    // Tabs: one panel visible at a time, arrows move between tabs.
    const tabs = p.locator('[role=tab]');
    const n = await tabs.count();
    assert.ok(n >= 1);
    assert.equal(await p.locator('[role=tabpanel]:visible').count(), 1);
    if (n > 1) {
      await tabs.first().focus();
      await p.keyboard.press('ArrowRight');
      assert.equal(await tabs.nth(1).getAttribute('aria-selected'), 'true');
      assert.equal(await p.locator('[role=tabpanel]:visible').count(), 1);
      assert.equal(await p.locator('[role=tabpanel]:visible').getAttribute('id'), await tabs.nth(1).getAttribute('aria-controls'));
      await p.keyboard.press('Home');
      assert.equal(await tabs.first().getAttribute('aria-selected'), 'true');
    }

    // Review mode with no mouse: open it from the keyboard, decide with 2 (meets), with C, and with the radios + Enter.
    await p.locator('#iniciar-revision').focus();
    await p.keyboard.press('Enter');
    assert.equal(await p.locator('dialog#revision').evaluate((d) => d.open), true);
    const idOf = () => p.locator('#rev-decision [data-decision]').first().getAttribute('data-decision');
    const first = await idOf();
    await p.keyboard.press('2');
    assert.notEqual(await idOf(), first, '2 decides "meets" and moves to the next check');
    assert.equal(await p.evaluate((id) => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('lhmh:'))))?.decisions?.[id]?.decision, first), 'pass');
    const second = await idOf();
    await p.keyboard.press('v');
    await p.keyboard.press('Tab'); // each option is a Tab stop: first "does not meet", now "meets"
    assert.equal(await p.evaluate(() => document.activeElement.value), 'pass');
    await p.keyboard.press('Enter');
    assert.notEqual(await idOf(), second, 'Enter on a radio moves to the next check');
    const decided = await p.evaluate((id) => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('lhmh:')))).decisions[id].decision, second);
    assert.equal(decided, 'pass');
    assert.equal(await p.evaluate(() => document.activeElement.id), 'rev-decision-t', 'focus stays on the decision so the next key works');
    // The focus stays inside the dialog however many times you Tab, in both directions; Escape closes it.
    for (let i = 0; i < 40; i++) { await p.keyboard.press('Tab'); assert.equal(await p.evaluate(() => !!document.activeElement.closest('dialog#revision')), true); }
    for (let i = 0; i < 40; i++) { await p.keyboard.press('Shift+Tab'); assert.equal(await p.evaluate(() => !!document.activeElement.closest('dialog#revision')), true); }
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('dialog#revision').evaluate((d) => d.open), false);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
