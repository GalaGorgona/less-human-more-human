// All of phase 4: group, find templates, set impact and effort, order and pick where to start.
import { groupFindings } from './group.js';
import { compareForReport, startHere } from './priority.js';
import { LEVELS } from './impact.js';
import { externalSummary } from './external.js';
import { weightSummary } from './weight.js';
import { beyondWcag } from './beyond.js';
import { buildMatrix } from './matrix.js';
import { withAssistFindings } from './assistFindings.js';
import { buildManual, componentsSummary, cookieBannerSummary } from '../manual/generate.js';

export function analyse(data) {
  const criticalUrls = new Set((data.sample?.process ?? []).map((p) => p.url));
  const { pageFindings, findings: grouped } = groupFindings(withAssistFindings(data), { criticalUrls });
  const findings = [...grouped].sort(compareForReport);
  const top = startHere(findings);
  const byLevel = Object.fromEntries(LEVELS.map((l) => [l, findings.filter((f) => f.impact === l).length]));
  const byScope = {};
  for (const f of findings) byScope[f.scope ?? 'none'] = (byScope[f.scope ?? 'none'] ?? 0) + 1;
  const manual = buildManual(data);
  return {
    pageFindings,
    findings,
    startHere: top,
    components: componentsSummary(data),
    manual,
    matrix: buildMatrix({ findings, manual }),
    external: externalSummary(data),
    beyond: beyondWcag(data),
    weight: weightSummary(data),
    cookieBanner: cookieBannerSummary(data),
    summary: { pagesAnalysed: data.pages.filter((p) => !p.skipped && p.results.some((r) => !r.error)).length, findings: findings.length, byLevel, byScope },
  };
}
