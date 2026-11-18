// report.json (CLAUDE.md, 10.3): the data of the report without format, to reuse in other tools.
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

export function buildReportJson(data, analysis, t) {
  const { generated, ...manual } = analysis.manual;
  return {
    tool: { name: 'less-human-more-human', version, by: 'Gala Hidalgo, Gorgona Studio' },
    lang: t.lang,
    depth: data.depth ?? 'full',
    url: data.url,
    scannedAt: data.scannedAt,
    disclaimer: `${t('cli.limits_1')} ${t('cli.limits_2')}`,
    methodology: {
      axeVersion: data.axeVersion, axeTags: data.axeTags, browser: data.browser, viewports: data.viewports, depth: data.depth ?? 'full',
      robots: data.sample?.robots, sampleSeed: data.sample?.seed, timing: data.timing,
    },
    sample: data.sample,
    summary: analysis.summary,
    startHere: analysis.startHere,
    findings: analysis.findings,
    manual,
    assist: data.assist,
    matrix: analysis.matrix,
    external: analysis.external,
    weight: analysis.weight,
    beyond: analysis.beyond,
    components: analysis.components.byPage,
    cookieBanner: analysis.cookieBanner,
  };
}
