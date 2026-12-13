import { parseArgs } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { scanSite, readUrlsFile } from '../scan/scanSite.js';
import { viewportNames } from '../scan/viewports.js';
import { analyse } from '../analyze/analyse.js';
import { normalizeUrl, sameSite } from '../sample/urls.js';
import { LANGS, createT, detectLang } from '../i18n/index.js';
import { buildReportJson } from '../report/json.js';
import { buildReportHtml, collectImagePaths, loadImages } from '../report/html.js';
import { buildSummaryHtml } from '../report/summary.js';
import { formatBytes, formatPlan, formatSummary, progressLine } from './summary.js';

function fail(t, message) {
  console.error(`${t('cli.error', { message })}\n${t('cli.usage')}`);
  return 2;
}

const isHttpUrl = (value) => {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

// Returns the process exit code: 0 ok, 1 scan failed, 2 wrong usage.
export async function run(argv) {
  // Messages before --lang is known use the system language.
  let t = createT(detectLang());
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        page: { type: 'boolean', default: false },
        sitemap: { type: 'string' },
        urls: { type: 'string' },
        'max-pages': { type: 'string', default: '20' },
        critical: { type: 'string' },
        'respect-robots': { type: 'boolean', default: false },
        out: { type: 'string', default: './lhmh-report' },
        viewport: { type: 'string', default: 'both' },
        lang: { type: 'string' },
        depth: { type: 'string', default: 'full' },
        auditor: { type: 'string' },
      },
    });
  } catch (err) {
    return fail(t, t('cli.err.bad_options', { detail: err.message }));
  }
  const { values, positionals } = parsed;

  if (values.lang !== undefined) {
    if (!LANGS.includes(values.lang)) return fail(t, t('cli.err.bad_lang', { value: values.lang }));
    t = createT(values.lang);
  }

  if (positionals.length !== 1) return fail(t, t('cli.err.one_url'));
  if (!isHttpUrl(positionals[0])) return fail(t, t('cli.err.bad_url', { value: positionals[0] }));
  const url = normalizeUrl(positionals[0]);
  let viewports;
  try {
    viewports = viewportNames(values.viewport);
  } catch {
    return fail(t, t('cli.err.bad_viewport', { value: values.viewport }));
  }
  if (!['full', 'quick'].includes(values.depth)) return fail(t, t('cli.err.bad_depth', { value: values.depth }));
  if (!/^[1-9]\d*$/.test(values['max-pages'])) return fail(t, t('cli.err.bad_max_pages', { value: values['max-pages'] }));
  const maxPages = Number(values['max-pages']);
  if (values.sitemap !== undefined && !isHttpUrl(values.sitemap)) return fail(t, t('cli.err.bad_sitemap', { value: values.sitemap }));

  const critical = (values.critical ?? '').split(',').map((c) => c.trim()).filter(Boolean);
  for (const c of critical) {
    const resolved = normalizeUrl(c, { base: url });
    if (!resolved || !sameSite(resolved, url)) return fail(t, t('cli.err.bad_critical', { value: c }));
  }

  let urlsList = [];
  if (values.urls !== undefined && !values.page) {
    try {
      urlsList = await readUrlsFile(values.urls);
    } catch {
      return fail(t, t('cli.err.urls_file', { file: values.urls }));
    }
    if (!urlsList.length) return fail(t, t('cli.err.urls_empty', { file: values.urls }));
  }

  const auditor = (values.auditor ?? '').trim();
  const mode = values.page ? 'page' : values.urls !== undefined ? 'urls' : 'site';
  const outDir = path.resolve(values.out);
  await mkdir(outDir, { recursive: true });
  console.log(t('cli.analysing', { url }));
  let data;
  try {
    data = await scanSite({
      url,
      mode,
      depth: values.depth,
      outDir,
      viewports,
      maxPages,
      critical,
      sitemapUrl: values.sitemap,
      urlsList,
      respectRobots: values['respect-robots'],
      onPlan: (sample) => console.log(formatPlan(sample, viewports, t, values.depth) + '\n'),
      onAssistPhase: (phase, count) => console.log('\n' + t(`cli.assist_phase_${phase}`, { count })),
      onPageDone: (done, total, page, info) => {
        if (total > 1) console.log(progressLine(done, total, page, info, t));
      },
    });
  } catch (err) {
    if (err?.code !== 'LHMH_NO_BROWSER') throw err;
    console.error(t('cli.error', { message: t('cli.err.no_browser', { version: err.playwrightVersion }) }));
    console.error('\n' + t('cli.guide', { url: t('guide.url') }));
    return 1;
  }
  const analysis = analyse(data);

  const rawFile = path.join(outDir, 'raw-results.json');
  const listsFile = path.join(outDir, 'review-lists.json');
  const findingsFile = path.join(outDir, 'findings.json');
  // The lists to review (images, links, headings) go in their own file, not in the raw results.
  const lists = Object.fromEntries(data.pages.map((p) => [p.url, p.results.find((r) => r.lists)?.lists]).filter(([, l]) => l));
  await writeFile(rawFile, JSON.stringify(data, (key, value) => (key === 'lists' ? undefined : value), 2));
  await writeFile(listsFile, JSON.stringify(lists, null, 2));
  // report.json is the whole data; findings.json keeps the same content under its earlier name.
  const reportFile = path.join(outDir, 'report.json');
  const report = JSON.stringify(buildReportJson(data, analysis, t), null, 2);
  await writeFile(reportFile, report);
  await writeFile(findingsFile, report);
  // report.html: a single file. Images go inside it as long as they are small enough; if not, it points to the folder.
  const images = await loadImages(outDir, collectImagePaths(analysis));
  const htmlFile = path.join(outDir, 'report.html');
  await writeFile(htmlFile, buildReportHtml(data, analysis, t, { images: images.map, auditor }));
  // summary.html: the preliminary summary for the client. The reviewed one is exported from report.html once a person has set the verdicts.
  const summaryFile = path.join(outDir, 'summary.html');
  await writeFile(summaryFile, buildSummaryHtml(data, analysis, t, { mode: 'preliminary' }));

  console.log(formatSummary(data, analysis, t));
  console.log(`\n${t('cli.raw_saved', { file: rawFile })}`);
  console.log(t('cli.findings_saved', { file: findingsFile }));
  console.log(t('cli.report_saved', { file: reportFile }));
  console.log(t('cli.html_saved', { file: htmlFile }));
  console.log(t('cli.summary_saved', { file: summaryFile }));
  if (!images.embedded) console.log(t('cli.html_images_folder', { size: formatBytes(images.bytes, t) }));
  console.log(t('cli.lists_saved', { file: listsFile }));
  console.log('\n' + t('cli.guide', { url: t('guide.url') }));
  const analysed = data.pages.filter((p) => !p.skipped);
  const allFailed = analysed.length === 0 || analysed.every((p) => p.results.every((r) => r.error));
  return allFailed ? 1 : 0;
}
