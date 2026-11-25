// Builds the readable terminal text. Pure functions: no I/O.
import { axeHelp } from '../i18n/index.js';
import { reviewTitle } from '../manual/generate.js';
import { explain } from '../analyze/explanations.js';
import { LEVELS } from '../analyze/impact.js';
import { estimateMinutes, MANY_URLS } from '../scan/scanSite.js';

const AXE_IMPACTS = ['critical', 'serious', 'moderate', 'minor'];
const rank = (impact) => {
  const i = AXE_IMPACTS.indexOf(impact);
  return i === -1 ? AXE_IMPACTS.length : i;
};

export function viewportLabel(name, t) {
  return t(`cli.viewport.${name}`);
}

export function errorReason(error, t) {
  return error.code === 'http' ? t('cli.reason.http', { status: error.status }) : t('cli.reason.failed', { detail: error.detail });
}

// Why a page entered the sample, in words.
export function reasonText(reason, t) {
  switch (reason.code) {
    case 'critical': return t('reason.critical', { step: reason.detail });
    case 'mandatory': return t(`reason.mandatory.${reason.detail}`);
    case 'template-extra': return t('reason.template-extra', { type: reason.detail });
    case 'template': return t('reason.template', { type: reason.detail === 'single' ? t('type.single') : reason.detail });
    case 'language-home': return t('reason.language-home', { lang: reason.detail });
    default: return t(`reason.${reason.code}`);
  }
}

// Rule description in the report language: axe's own translation, else our title, else axe's English.
export function ruleHelp(rule, t) {
  const axe = axeHelp(rule, t.lang);
  if (t.lang === 'en' || axe !== rule.help) return axe;
  return explain(rule.id, t)?.title ?? axe;
}

export function durationText(seconds, t) {
  const m = Math.floor(seconds / 60);
  return m ? t('cli.duration_min', { m, s: seconds % 60 }) : t('cli.duration_s', { s: seconds });
}

// Progress line after each page; once there are enough pages done it adds the time left.
export function progressLine(done, total, page, info, t) {
  const base = t('cli.progress', { done, total, url: page.url });
  if (info?.remainingSeconds == null) return base;
  return `${base} ${t('cli.progress_left', { time: durationText(Math.max(1, Math.round(info.remainingSeconds)), t) })}`;
}

// What is shown before any page is analysed: where the pages came from, warnings and the estimate.
export function formatPlan(sample, viewports, t, depth = 'full') {
  const lines = [];
  if (sample.mode === 'site') {
    lines.push(sample.sitemapFound
      ? t('cli.sitemap_found', { count: sample.candidates, files: sample.sitemaps.length })
      : t('cli.no_sitemap', { count: sample.candidates }));
    lines.push(sample.robots === 'respected' ? t('cli.robots_respected') : t('cli.robots_ignored'));
  }
  for (const w of sample.warnings) {
    if (w.code === 'no-sitemap') continue;
    if (w.code === 'mandatory-limit') {
      const names = w.detail.map((k) => (k === 'not-found' ? t('reason.not-found') : t(`reason.mandatory.${k}`))).join(', ');
      lines.push(t.plural('warn.mandatory-limit', w.detail.length, { pages: names }));
      continue;
    }
    lines.push(w.code === 'mandatory-missing' ? t(`warn.mandatory-missing.${w.detail}`) : t(`warn.${w.code}`, { url: w.url ?? '', detail: w.detail ?? '' }));
  }
  const labels = viewports.map((v) => viewportLabel(v, t)).join(t('cli.viewports_sep'));
  lines.push(t.plural('cli.plan', sample.pages.length, { viewports: labels, minutes: estimateMinutes(sample.pages.length, viewports.length, depth) }));
  if (depth === 'quick') lines.push(t('cli.depth_quick'));
  if (sample.mode === 'urls' && sample.pages.length > MANY_URLS) lines.push(t('cli.plan_many'));
  return lines.join('\n');
}

function pageLine(index, page, pageFindings, t) {
  const own = pageFindings.filter((f) => f.page === page.url);
  const reasons = page.reasons.map((r) => reasonText(r, t)).join('; ');
  let outcome;
  if (page.skipped) outcome = t(`skip.${page.skipped.code}`, { target: page.skipped.target ?? '' });
  else if (page.results.every((r) => r.error)) outcome = t('cli.viewport_failed_short', { reason: errorReason(page.results[0].error, t) });
  else outcome = own.length ? t.plural('cli.page_findings', own.length, { total: own.length }) : t('cli.page_no_findings');
  return `  ${index}. ${page.url}\n     ${reasons}\n     ${outcome}`;
}

function viewportDetail(result, t) {
  const lines = [''];
  const viewport = viewportLabel(result.viewport, t);
  if (result.error) {
    lines.push(t('cli.viewport_failed', { viewport, reason: errorReason(result.error, t) }));
    return lines;
  }
  lines.push(t.plural('cli.viewport_header', result.violations.length, { viewport, review: result.incomplete.length }));
  const sorted = [...result.violations].sort((a, b) => rank(a.impact) - rank(b.impact) || a.id.localeCompare(b.id));
  for (const v of sorted) {
    const impact = t(`impact.${v.impact ?? 'unknown'}`).padEnd(9);
    lines.push('  ' + t.plural('cli.rule_line', v.nodes.length, { impact, rule: v.id, help: ruleHelp(v, t) }));
  }
  return lines;
}

export function titleOf(f, t) {
  return explain(f.rule, t)?.title ?? ruleHelp({ id: f.rule, help: f.help }, t);
}

export function scopeText(f, t) {
  if (f.scope === 'global') return t('scope.global', { pages: f.pageCount });
  if (f.scope === 'type') return t('scope.type', { type: f.type, pages: f.pageCount });
  if (f.scope === 'repeated') return t('scope.repeated', { pages: f.pageCount });
  if (f.scope === 'single') return t('scope.single');
  return '';
}

// One finding as it is shown in the terminal.
function findingLines(index, f, t) {
  const facts = [t(`level.${f.impact}`), t(`effort.${f.effort}`), scopeText(f, t)].filter(Boolean).join(' · ');
  const lines = [`  ${index}. ${titleOf(f, t)} (${f.rule})`, `     ${facts}`];
  if (f.impactRaised) {
    lines.push(`     ${t('cli.raised', { from: t(`level.${f.baseImpact}`), reasons: f.impactReasons.map((r) => t(`raise.${r}`)).join(', ') })}`);
  }
  if (f.context) lines.push(`     ${t(`context.${f.context}`)}`);
  for (const selector of f.components ?? (f.component ? [f.component] : [])) lines.push(`     ${t('cli.component', { selector })}`);
  lines.push(`     ${t.plural('cli.occurrences', f.occurrences, {})}${f.wcag.length ? ` · WCAG ${f.wcag.join(', ')} (${f.level})` : ''}`);
  return lines;
}

// The manual checks and the components found, short: the full list is in findings.json.
// Detail of an assisted check for the terminal, from its evidence: [key, values].
function assistDetail(id, e) {
  switch (id) {
    case 'reflow-320': case 'kb-skip-link': return ['signs_of_checked', { signs: e.signs, checked: e.checked }];
    case 'zoom-200': case 'text-spacing': return ['signs_of_checked', { signs: e.signs, checked: e.checked }];
    case 'consistency': return ['consistency', { order: e.order.length, names: e.names.length, help: e.help.length }];
    case 'kb-no-traps': case 'kb-no-context-change': return ['signs_pages', { signs: e.signs }];
    case 'kb-focus-visible': return ['focus', { invisible: e.invisibleCount, covered: e.coveredCount, offscreen: e.offscreenCount ?? 0 }];
    case 'kb-tab-walk': return ['walked', { pages: e.checked }];
    case 'alt-quality': return ['images', { flagged: e.flagged, images: e.images }];
    case 'link-purpose': return ['links', { generic: e.generic, ambiguous: e.ambiguous, empty: e.empty }];
    case 'headings-outline': return ['headings', { skipped: e.skipped, empty: e.empty, noh1: e.pagesWithoutH1Count }];
    default: return null;
  }
}

// The assisted checks: what the tool found, with the verdict. It never says that something passes.
export function assistedLines(manual, data, t) {
  const assisted = manual.checks.filter((c) => c.assist);
  if (!assisted.length) return [];
  const lines = ['  ' + t('cli.assist_header')];
  for (const c of assisted) {
    const detail = assistDetail(c.id, c.assist.evidence);
    const text = detail && c.assist.verdict === 'signs' ? ` (${t(`assist.detail.${detail[0]}`, detail[1])})` : '';
    lines.push(`    - ${t('cli.assist_line', { name: t(`manual.${c.id}.name`), verdict: t(`assist.verdict.${c.assist.verdict}`), detail: text })}`);
  }
  const shots = data?.assist?.screenshots ?? 0;
  if (shots) lines.push('    ' + t('cli.assist_shots', { count: shots }));
  if (data?.assist?.screenshotsSkipped) lines.push('    ' + t('cli.assist_shots_limit', { count: data.assist.screenshotsSkipped }));
  return lines;
}

export function manualLines(analysis, t, data = null) {
  const { manual, components } = analysis;
  const lines = [''];
  if (manual.depth === 'quick') lines.push(t('cli.manual_quick', { count: manual.checks.length, omitted: manual.omitted }));
  lines.push(t('cli.manual_header', { count: manual.checks.length }));
  const fixed = ['keyboard', 'zoom', 'content', 'screenreader', 'mobile', 'display', 'consistency', 'more'].filter((g) => manual.byGroup[g]);
  lines.push('  ' + t('cli.manual_groups', { groups: fixed.map((g) => `${t(`manual.group.${g}`)} ${manual.byGroup[g]}`).join(' · ') }));
  lines.push(...assistedLines(manual, data, t));
  const detected = manual.checks.filter((c) => c.group === 'component');
  if (detected.length) {
    lines.push('  ' + t('cli.manual_detected_header'));
    for (const c of detected) {
      const reason = c.reason.code === 'detected' ? t.plural('manual.reason.detected', c.reason.count) : t(`manual.reason.${c.reason.code}`);
      lines.push(`    - ${t('cli.manual_detected_line', { name: t(`manual.${c.id}.name`), reason })}`);
    }
  }
  if (manual.byGroup.exists) lines.push('  ' + t('cli.manual_exists', { count: manual.byGroup.exists }));
  const review = manual.checks.filter((c) => c.group === 'review');
  if (review.length) {
    lines.push('  ' + t('cli.manual_review_header'));
    for (const c of review.slice(0, 5)) lines.push(`    - ${t('cli.manual_review_line', { title: reviewTitle(c, t), count: c.occurrences })}`);
    if (review.length > 5) lines.push(`    - … (${review.length - 5})`);
  }
  const ids = Object.keys(components.pagesPer);
  if (ids.length) {
    lines.push('', t('cli.components_header'));
    for (const id of ids) lines.push('  ' + t('cli.components_line', { name: t(`component.${id}`), pages: components.pagesPer[id] }));
  }
  const cb = analysis.cookieBanner;
  if (cb) {
    lines.push('');
    if (!cb.found) lines.push(t('cli.cookie_none'));
    else {
      lines.push(t('cli.cookie_found', { pages: cb.pages, total: cb.of, platform: cb.platforms.map((p) => (p === 'generic' ? t('cli.cookie_generic') : p)).join(', ') }));
      lines.push('  ' + t('cli.cookie_details', { covers: cb.covers, first: cb.firstInTabOrder, closable: cb.closableWithKeyboard, pages: cb.pages }));
    }
  }
  const foreignSheets = Object.values(components.byPage).some((p) => p.animations?.unreadableSheets > 0);
  if (foreignSheets) lines.push('', t('cli.animations_foreign'));
  lines.push(t('cli.manual_saved'));
  return lines;
}

const formatBytes = (bytes, t) => {
  const units = [['MB', 1024 * 1024], ['KB', 1024]];
  const [unit, size] = units.find(([, n]) => bytes >= n) ?? ['B', 1];
  const value = size === 1 ? String(bytes) : (bytes / size).toFixed(bytes / size >= 10 ? 0 : 1);
  return `${t.lang === 'es' ? value.replace('.', ',') : value} ${unit}`;
};
export { formatBytes };

// Third-party content, accessibility statement, page weight and coverage matrix (CLAUDE.md, 7.10, 9 and 10.4).
export function detectionLines(analysis, t) {
  const lines = [];
  const { thirdParty, statement } = analysis.external;
  const visible = thirdParty.filter((x) => x.visible);
  lines.push('', visible.length ? t('cli.third_found', { names: visible.map((x) => `${x.name} (${t(`external.kind.${x.kind}`)})`).join(', ') }) : t('cli.third_none'));
  if (!statement.found) {
    lines.push(t('cli.statement_none'));
    if (statement.missingFromSample) lines.push(t('cli.statement_not_sampled'));
  } else {
    lines.push(t('cli.statement_found', { url: statement.url }));
    lines.push(t(`cli.statement_contact_${statement.contact === true ? 'yes' : statement.contact === false ? 'no' : 'unknown'}`));
  }
  if (analysis.beyond.overlays.length) lines.push('', t('cli.beyond_overlay', { names: analysis.beyond.overlays.map((o) => (o.kind === 'toolbar' ? `${t('external.kind.overlay')}: ${o.detail}` : o.name)).join(', ') }));
  const { weight } = analysis;
  if (Object.keys(weight.summary).length) {
    lines.push('', t('cli.weight_header'));
    for (const [viewport, s] of Object.entries(weight.summary)) {
      lines.push(t('cli.weight_viewport', { viewport: viewportLabel(viewport, t), average: formatBytes(s.averageBytes, t), max: formatBytes(s.max.bytes, t), url: s.max.url }));
    }
    const rec = weight.recommendations;
    if (rec.legacyImages.count) lines.push(t('cli.weight_rec_legacy', { count: rec.legacyImages.count }));
    if (rec.oversizedImages.count) lines.push(t('cli.weight_rec_oversized', { count: rec.oversizedImages.count }));
    if (rec.heavyThirdPartyScripts.length) lines.push(t('cli.weight_rec_scripts', { domains: rec.heavyThirdPartyScripts.map((h) => h.domain).join(', ') }));
  }
  const c = analysis.matrix.counts;
  lines.push('', t('cli.matrix_line', { fail: c.fail, possible: c.possible, pending: c.pending, na: c.na }));
  if (analysis.matrix.incomplete) lines.push(t('cli.matrix_incomplete'));
  return lines;
}

export function formatSummary(data, analysis, t) {
  const { pageFindings, findings, startHere, summary } = analysis;
  const lines = [];
  if (data.pages.length === 1 && !data.pages[0].skipped) {
    for (const r of data.pages[0].results) lines.push(...viewportDetail(r, t));
  } else {
    lines.push('', t('cli.pages_header', { count: data.pages.length }));
    data.pages.forEach((p, i) => lines.push(pageLine(i + 1, p, pageFindings, t)));
  }
  const documents = data.sample?.documents ?? [];
  const robotsBlocked = (data.sample?.skipped ?? []).filter((s) => s.code === 'robots').length;
  if (documents.length) lines.push('', t.plural('cli.documents', documents.length));
  if (robotsBlocked) lines.push(t.plural('cli.robots_excluded', robotsBlocked));
  for (const w of data.sample?.warnings ?? []) {
    if (w.code === 'not-found-soft') lines.push('', t('warn.not-found-soft'));
  }

  lines.push('');
  if (findings.length === 0) {
    lines.push(t('cli.findings_none'));
  } else {
    lines.push(t('cli.levels_header', { total: findings.length }));
    for (const level of LEVELS) lines.push(`  ${t(`level.${level}`)}: ${summary.byLevel[level]}`);
    const templates = (summary.byScope.global ?? 0) + (summary.byScope.type ?? 0);
    if (templates) lines.push(t.plural('cli.templates', templates, {}));
    lines.push('', t('cli.start_header'));
    startHere.forEach((f, i) => lines.push(...findingLines(i + 1, f, t)));
  }
  if (analysis.manual) lines.push(...manualLines(analysis, t, data));
  lines.push(...detectionLines(analysis, t));
  if (data.timing) {
    lines.push('', t('cli.time_summary', { actual: durationText(data.timing.actualSeconds, t), estimated: durationText(data.timing.estimatedSeconds, t) }));
  }
  lines.push('', t('cli.limits_1'), t('cli.limits_2'));
  return lines.join('\n');
}
