// Builds the readable terminal summary. Pure function: no I/O.
import { axeHelp } from '../i18n/index.js';
import { explain } from '../analyze/explanations.js';
import { IMPACTS_BY_SEVERITY, countByImpact } from '../analyze/normalize.js';

const rank = (impact) => {
  const i = IMPACTS_BY_SEVERITY.indexOf(impact);
  return i === -1 ? IMPACTS_BY_SEVERITY.length : i;
};

// Rule description in the report language: axe's own translation, else our title, else axe's English.
function ruleHelp(rule, t) {
  const axe = axeHelp(rule, t.lang);
  if (t.lang === 'en' || axe !== rule.help) return axe;
  return explain(rule.id, t)?.title ?? axe;
}

export function viewportLabel(name, t) {
  return t(`cli.viewport.${name}`);
}

export function errorReason(error, t) {
  return error.code === 'http' ? t('cli.reason.http', { status: error.status }) : t('cli.reason.failed', { detail: error.detail });
}

export function formatSummary(data, findings, t) {
  const lines = [];
  for (const r of data.results) {
    lines.push('');
    const viewport = viewportLabel(r.viewport, t);
    if (r.error) {
      lines.push(t('cli.viewport_failed', { viewport, reason: errorReason(r.error, t) }));
      continue;
    }
    lines.push(t.plural('cli.viewport_header', r.violations.length, { viewport, review: r.incomplete.length }));
    const sorted = [...r.violations].sort((a, b) => rank(a.impact) - rank(b.impact) || a.id.localeCompare(b.id));
    for (const v of sorted) {
      const impact = t(`impact.${v.impact ?? 'unknown'}`).padEnd(9);
      lines.push('  ' + t.plural('cli.rule_line', v.nodes.length, { impact, rule: v.id, help: ruleHelp(v, t) }));
    }
  }
  lines.push('');
  if (findings.length === 0) {
    lines.push(t('cli.findings_none'));
  } else {
    const counts = countByImpact(findings);
    const breakdown = IMPACTS_BY_SEVERITY.filter((i) => counts[i])
      .map((i) => t('cli.breakdown_item', { count: counts[i], impact: t(`impact.${i}${counts[i] === 1 ? '' : '_plural'}`) }))
      .join(', ');
    lines.push(t('cli.findings_summary', { total: findings.length, breakdown }));
  }
  lines.push('');
  lines.push(t('cli.limits_1'));
  lines.push(t('cli.limits_2'));
  return lines.join('\n');
}
