// Builds the readable terminal summary from the raw scan data. Pure function: no I/O.

const IMPACT_ORDER = ['critical', 'serious', 'moderate', 'minor'];

function impactRank(impact) {
  const i = IMPACT_ORDER.indexOf(impact);
  return i === -1 ? IMPACT_ORDER.length : i;
}

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

export function formatSummary(data) {
  const lines = [];
  for (const r of data.results) {
    lines.push('');
    if (r.error) {
      lines.push(`${r.viewport}: could not be analysed. ${r.error}`);
      continue;
    }
    lines.push(`${r.viewport}: ${plural(r.violations.length, 'rule failed', 'rules failed')}, ${r.incomplete.length} to review by hand`);
    const sorted = [...r.violations].sort(
      (a, b) => impactRank(a.impact) - impactRank(b.impact) || a.id.localeCompare(b.id),
    );
    for (const v of sorted) {
      const impact = (v.impact ?? 'unknown').padEnd(8);
      lines.push(`  ${impact} ${v.id} (${plural(v.nodes.length, 'element', 'elements')}): ${v.help}`);
    }
  }
  lines.push('');
  lines.push('Automatic analysis detects only part of the accessibility problems.');
  lines.push('This is not a compliance result: the rest needs human review.');
  return lines.join('\n');
}
