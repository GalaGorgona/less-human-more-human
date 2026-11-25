// summary.html: the short, plain-language summary for the client (CLAUDE.md, section 10.5).
// buildSummaryHtml is pure. Two modes:
//   'preliminary' - what the tool writes on every run: nobody has reviewed it, the pending criteria are "to review by hand".
//   'final'       - made from the technical report once a person has set the verdicts: export date and the auditor's name.
//                   Inside report.html it is kept as a template (counts and dates are filled in by the browser).
import { readFileSync } from 'node:fs';
import { explain } from '../analyze/explanations.js';
import { titleOf, scopeText, viewportLabel } from '../cli/summary.js';
import { LOGO_SVG } from './logo.js';
import { VERDICTS } from '../analyze/matrix.js';
import { CSS, FOOTER_HTML, GITHUB_ICON, REPO_URL, chip, esc, hostOf, helpers, raw } from './html.js';

const SUMMARY_CSS = readFileSync(new URL('./assets/summary.css', import.meta.url), 'utf8');
export const BASE_CSS_MARK = '/*BASE_CSS*/';
export const EXPORTED_MARK = '__EXPORTED__';

const ALERT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9.25"/><path d="M12 7.5v5.5"/><circle cx="12" cy="16.6" r=".6" fill="currentColor"/></svg>';

export function buildSummaryHtml(data, analysis, t, { mode = 'preliminary', auditor = '', embedBaseCss = true } = {}) {
  const final = mode === 'final';
  const { x } = helpers(t);
  const host = hostOf(data.url);
  const { startHere, matrix, manual, external, beyond } = analysis;
  const analysed = data.pages.filter((p) => !p.skipped && p.results.some((r) => !r.error));
  const viewports = (data.viewports ?? []).map((v) => viewportLabel(v, t)).join(t('cli.viewports_sep'));
  const date = new Date(data.scannedAt).toLocaleDateString(t.lang === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'long' });
  const counts = matrix.counts;
  const wide = (label) => `<span class="v-t">${label}</span>`;

  // ---- Header
  const signature = [
    `<div><dt>${esc(t('summary.analysed_on'))}</dt><dd>${esc(date)}</dd></div>`,
    final ? `<div><dt>${esc(t('summary.exported_on'))}</dt><dd data-exported>${EXPORTED_MARK}</dd></div>` : '',
    final ? `<div class="firma-auditor"><dt>${esc(t('summary.signed_by'))}</dt><dd data-auditor>${esc(auditor)}</dd></div>` : '',
  ].join('');
  const header = `
<header class="cab">
  <div class="marca"><span class="marca-nombre">${LOGO_SVG}</span></div>
  <p class="eyebrow">${esc(t('summary.eyebrow'))}</p>
  <h1>${esc(host)}</h1>
  <p><span class="sello">${esc(t(final ? 'summary.badge_final' : 'summary.badge_prelim'))}</span></p>
  ${final ? '' : `<p class="nota-auto"><em>${esc(t('summary.auto_note'))}</em></p>`}
  <dl class="firma">${signature}</dl>
</header>`;

  // ---- What was analysed
  const what = `
<section aria-labelledby="r1"><h2 id="r1">${esc(t('summary.what_title'))}</h2>
  <p>${x(data.mode === 'page' ? 'summary.what_page' : 'summary.what_site', { pages: t.plural('report.pages_count', analysed.length), host, viewports })}</p>
  <p>${x('summary.what_manual')}</p></section>`;

  // ---- Overall state
  // "Not applicable (to be confirmed)" is still something a person has to look at: in the preliminary summary it counts as "to review".
  // In the reviewed one the browser decides: a "not applicable" the person has not touched also counts as "to review".
  const toReview = counts.pending + counts.na;
  const shown = final ? VERDICTS : ['fail', 'possible', 'pending'];
  const shownCount = (v) => (!final && v === 'pending' ? toReview : counts[v]);
  const boxes = shown.map((v) => {
    const label = v === 'pending' && !final ? esc(t('summary.pending_prelim')) : null;
    const chipHtml = label ? `<span class="v v-pending"><b aria-hidden="true">…</b> ${wide(label)}</span>` : chip(v, t(v === 'pending' && final ? 'summary.pending_final_label' : `matrix.verdict.${v}`));
    const caption = t(`summary.cap.${v === 'pending' ? (final ? 'pending_final' : 'pending_prelim') : v}`);
    return `<li>${chipHtml}<b data-count="${v}">${shownCount(v)}</b><small>${esc(caption)}</small></li>`;
  }).join('');
  const countNo = (v) => raw(`<strong data-count="${v}">${shownCount(v)}</strong>`);
  const opening = x(final ? 'summary.open_final' : 'summary.open_prelim', { fail: countNo('fail'), possible: countNo('possible'), pending: countNo('pending') });
  const state = `
<section aria-labelledby="r2"><h2 id="r2">${esc(t('summary.state_title'))}</h2>
  <p class="apertura">${opening}</p>
  <p>${x(final ? 'summary.state_final' : 'summary.state_prelim', { count: matrix.criteria.length })}</p>
  <ul class="estado" aria-label="${esc(t('report.by_verdict'))}">${boxes}</ul>
  <p class="aviso" role="note" data-incomplete${toReview ? '' : ' hidden'}>${ALERT_ICON}<span>${x('summary.incomplete')}</span></p>
  <p class="aviso" role="note" data-complete${toReview ? ' hidden' : ''}>${ALERT_ICON}<span>${x('summary.complete')}</span></p></section>`;

  // ---- Where to start
  // Only rules with an explanation of our own: the summary never shows axe's technical title.
  const explained = startHere.filter((f) => explain(f.rule, t));
  const steps = explained.slice(0, 3).map((f) => {
    const e = explain(f.rule, t);
    const raw = scopeText(f, t);
    const where = raw ? raw[0].toUpperCase() + raw.slice(1) : '';
    return `<li><div><h3>${esc(titleOf(f, t))}</h3>
      <p>${x(`rule.${f.rule}.what`)}</p>
      <p>${x(`rule.${f.rule}.who`)} ${where ? `<strong>${esc(where)}.</strong>` : ''}</p>
      <p class="meta">${esc(t('summary.done_by', { who: t(`summary.doer.${f.effort}`), effort: t(`summary.effort_level.${f.effort}`) }))}</p></div></li>`;
  }).join('');
  const start = `
<section aria-labelledby="r3"><h2 id="r3">${esc(t('summary.start_title'))}</h2>
  ${steps ? `<p>${esc(t('summary.start_intro'))}</p><ol class="pasos">${steps}</ol>` : `<p>${esc(t(startHere.length ? 'summary.start_see_report' : 'summary.start_none'))}</p>`}</section>`;

  // ---- What was not reviewed
  const statement = external.statement;
  const visibleThird = external.thirdParty.filter((p) => p.visible);
  const notReviewed = [
    statement.found ? 'summary.nr_statement_found' : 'summary.nr_statement_none',
    visibleThird.length ? 'summary.nr_third' : null,
    external.documents.length ? 'summary.nr_docs' : null,
  ].filter(Boolean).map((key) => `<li>${x(key, { names: visibleThird.map((p) => p.name).join(', '), count: external.documents.length })}</li>`).join('');
  const unreviewed = `
<section aria-labelledby="r4"><h2 id="r4">${esc(t('summary.nr_title'))}</h2><ul class="simple">${notReviewed}</ul></section>`;

  // ---- Other observations (not failures): accessibility toolbars
  const observations = beyond.overlays.length
    ? `
<section aria-labelledby="r4b"><h2 id="r4b">${esc(t('summary.obs_title'))}</h2><ul class="simple"><li>${x('summary.nr_overlay')}</li></ul></section>`
    : '';

  // ---- Next steps: what the client does and what the person who signs the audit does
  const next = [
    startHere.length ? `<li>${esc(t('summary.next_fix'))}</li>` : '',
    `<li data-incomplete${toReview ? '' : ' hidden'}>${esc(t(final ? 'summary.next_manual_final' : 'summary.next_manual_prelim'))}</li>`,
    `<li>${esc(t('summary.next_rescan'))}</li>`,
    statement.found ? '' : `<li>${esc(t('summary.next_statement'))}</li>`,
  ].join('');
  const nextSection = `
<section aria-labelledby="r5"><h2 id="r5">${esc(t('summary.next_title'))}</h2><ul class="simple">${next}</ul></section>`;

  const limits = `
<div class="limites" role="note" aria-labelledby="lim"><span class="dot" aria-hidden="true"></span><div><strong id="lim">${esc(t('summary.limits_title'))}</strong><p>${esc(t('cli.limits_1'))} ${esc(t('cli.limits_2'))}</p></div></div>`;
  const footer = `<footer><p>${FOOTER_HTML}.</p><p><a class="cta-repo" href="${REPO_URL}">${GITHUB_ICON}<span>${esc(t('report.repository'))}</span></a></p></footer>`;

  return `<!doctype html>
<html lang="${t.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Less Human, More Human (Gorgona Studio)">
<title>${esc(t('summary.title', { host }))}</title>
<style>${embedBaseCss ? CSS : BASE_CSS_MARK}
${SUMMARY_CSS}</style>
</head>
<body>
<div class="res">
${header}
${what}
${state}
${start}
${unreviewed}
${observations}
${nextSection}
${limits}
${footer}
</div>
</body>
</html>
`;
}
