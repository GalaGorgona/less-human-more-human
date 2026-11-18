import { parseArgs } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { scanPageRaw } from '../scan/scanPage.js';
import { viewportNames } from '../scan/viewports.js';

const USAGE = `Usage: less-human-more-human <url> --page [--out <folder>] [--viewport mobile|desktop|both]`;

function fail(message, code = 2) {
  console.error(`Error: ${message}\n${USAGE}`);
  return code;
}

// Returns the process exit code: 0 ok, 1 scan failed, 2 wrong usage.
export async function run(argv) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        page: { type: 'boolean', default: false },
        out: { type: 'string', default: './lhmh-report' },
        viewport: { type: 'string', default: 'both' },
      },
    });
  } catch (err) {
    return fail(err.message);
  }
  const { values, positionals } = parsed;

  if (positionals.length !== 1) return fail('Give exactly one URL.');
  let url;
  try {
    url = new URL(positionals[0]);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
  } catch {
    return fail(`"${positionals[0]}" is not a valid http(s) URL.`);
  }
  let viewports;
  try {
    viewports = viewportNames(values.viewport);
  } catch (err) {
    return fail(err.message);
  }
  if (!values.page) {
    return fail('Analysing the whole website is not available yet; it arrives in the next phase. Add --page to analyse only this URL.');
  }

  console.log(`Analysing ${url.href} (${viewports.join(' and ')})...`);
  const data = await scanPageRaw(url.href, viewports);

  const outDir = path.resolve(values.out);
  await mkdir(outDir, { recursive: true });
  const file = path.join(outDir, 'raw-results.json');
  await writeFile(file, JSON.stringify(data, null, 2));

  for (const r of data.results) {
    if (r.error) console.log(`  ${r.viewport}: could not be analysed. ${r.error}`);
    else console.log(`  ${r.viewport}: ${r.violations.length} rules failed, ${r.incomplete.length} need review`);
  }
  console.log(`Raw results saved to ${file}`);
  return data.results.every((r) => r.error) ? 1 : 0;
}
