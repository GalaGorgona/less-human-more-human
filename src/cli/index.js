import { parseArgs } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { scanPageRaw } from '../scan/scanPage.js';
import { viewportNames } from '../scan/viewports.js';
import { normalizeFindings } from '../analyze/normalize.js';
import { LANGS, createT, detectLang } from '../i18n/index.js';
import { formatSummary, viewportLabel } from './summary.js';

function fail(t, message) {
  console.error(`${t('cli.error', { message })}\n${t('cli.usage')}`);
  return 2;
}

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
        out: { type: 'string', default: './lhmh-report' },
        viewport: { type: 'string', default: 'both' },
        lang: { type: 'string' },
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
  let url;
  try {
    url = new URL(positionals[0]);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
  } catch {
    return fail(t, t('cli.err.bad_url', { value: positionals[0] }));
  }
  let viewports;
  try {
    viewports = viewportNames(values.viewport);
  } catch {
    return fail(t, t('cli.err.bad_viewport', { value: values.viewport }));
  }
  if (!values.page) return fail(t, t('cli.err.whole_site'));

  const labels = viewports.map((v) => viewportLabel(v, t)).join(t('cli.viewports_sep'));
  console.log(t('cli.analysing', { url: url.href, viewports: labels }));
  const data = await scanPageRaw(url.href, viewports);
  const findings = normalizeFindings(data);

  const outDir = path.resolve(values.out);
  await mkdir(outDir, { recursive: true });
  const rawFile = path.join(outDir, 'raw-results.json');
  const findingsFile = path.join(outDir, 'findings.json');
  await writeFile(rawFile, JSON.stringify(data, null, 2));
  await writeFile(findingsFile, JSON.stringify({ url: data.url, scannedAt: data.scannedAt, findings }, null, 2));

  console.log(formatSummary(data, findings, t));
  console.log(`\n${t('cli.raw_saved', { file: rawFile })}`);
  console.log(t('cli.findings_saved', { file: findingsFile }));
  return data.results.every((r) => r.error) ? 1 : 0;
}
