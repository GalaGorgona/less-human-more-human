// Coverage matrix (CLAUDE.md, 10.4): the 55 criteria with the verdict the tool can pre-fill.
// The tool never says "meets" (Cumple): that is only for the person who audits, in the report.
import { CRITERIA, AUTOMATION, levelOf } from '../wcag/criteria.js';
import { CHECKS } from '../manual/checks.js';

export const VERDICTS = ['fail', 'possible', 'pending', 'na', 'pass']; // pass can only be set by a person

// findings: grouped findings (analyse). manual: buildManual result (generated checks, kept checks).
export function buildMatrix({ findings, manual }) {
  const generated = new Map(manual.generated.map((g) => [g.id, g]));
  const kept = new Set(manual.checks.map((c) => c.id));
  const rows = CRITERIA.map((id) => {
    const failing = findings.filter((f) => !f.own && f.wcag?.includes(id));
    const related = findings.filter((f) => f.relatedWcag?.includes(id) && !failing.includes(f));
    const covering = CHECKS.filter((c) => c.wcag.includes(id));
    const present = covering.filter((c) => generated.has(c.id));
    // kb-tab-walk only sums up the specific checks (traps, focus, context), which already point at their own criteria.
    const withSigns = present.filter((c) => c.id !== 'kb-tab-walk' && generated.get(c.id).assist?.verdict === 'signs');

    let verdict = 'pending';
    if (failing.length) verdict = 'fail';
    else if (related.length || withSigns.length) verdict = 'possible';
    else if (covering.length && covering.every((c) => c.when !== 'always' && c.when !== 'exists') && !present.length) verdict = 'na';

    return {
      id, level: levelOf(id), verdict, automation: AUTOMATION[id] ?? 'no',
      sources: {
        findings: failing.map((f) => f.id),
        related: related.map((f) => f.id),
        assisted: withSigns.map((c) => c.id),
        checks: present.filter((c) => kept.has(c.id)).map((c) => c.id),
        omittedChecks: present.filter((c) => !kept.has(c.id)).map((c) => c.id),
      },
    };
  });
  const counts = Object.fromEntries(VERDICTS.map((v) => [v, rows.filter((r) => r.verdict === v).length]));
  return { criteria: rows, counts, incomplete: counts.pending > 0 };
}
