// report.html (CLAUDE.md, section 10): one self-contained file, WCAG 2.2 AA, in the Gorgona Studio visual direction.
// buildReportHtml is pure: images come in as a map from relative path to the URL to use (data URI or relative path).
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { LEVELS } from '../analyze/impact.js';
import { explain, wcagName } from '../analyze/explanations.js';
import { VERDICTS } from '../analyze/matrix.js';
import { SESSIONS } from '../manual/checks.js';
import { reviewTitle } from '../manual/generate.js';
import { reasonText, ruleHelp, titleOf, scopeText, viewportLabel, errorReason, formatBytes, durationText } from '../cli/summary.js';
import { LOGO_SVG } from './logo.js';
import { EXAMPLES } from './examples.js';
import { buildSummaryHtml, BASE_CSS_MARK } from './summary.js';

const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const read = (name) => readFileSync(new URL(`./assets/${name}`, import.meta.url));
const FONT_FACE = `@font-face{font-family:'Inter Variable';font-style:normal;font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,${read('inter-latin-wght-normal.woff2').toString('base64')}) format('woff2');}`;
export const CSS = FONT_FACE + read('report.css').toString('utf8');
const SCRIPT = read('report.js').toString('utf8');

export const REPO_URL = 'https://github.com/GalaGorgona/less-human-more-human';
export const FOOTER_TEXT = 'Generated with Less Human, More Human, an open-source tool by Gala Hidalgo, Gorgona Studio';
// Same sentence with the two names set in Inter ExtraBold (CSS .pie-marca); stripping the tags gives FOOTER_TEXT.
export const FOOTER_HTML = 'Generated with <strong class="pie-marca">Less Human, More Human</strong>, an open-source tool by Gala Hidalgo, <strong class="pie-marca">Gorgona Studio</strong>';
export const GITHUB_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>';
export const EMBED_LIMIT_BYTES = 5 * 1024 * 1024;
const SYMBOLS = { fail: '✕', possible: '!', pending: '…', na: '–', pass: '✓' };
const ASSIST_CHIP = { signs: ['possible', '!'], 'no-signs': ['pending', '…'], unable: ['na', '–'] };
const AFFECTS = [
  [/^1\.1\.|^1\.2\.|^1\.3\.1|^1\.3\.2|^4\.1\./, ['screenreader']],
  [/^1\.4\.1$/, ['colorblind', 'lowvision']],
  [/^1\.4\.(3|4|10|11|12|13)$/, ['lowvision']],
  [/^2\.1\.|^2\.4\.(1|3|7|11)$/, ['keyboard', 'screenreader']],
  [/^2\.5\./, ['mobile', 'keyboard']],
  [/^2\.[2-4]\.|^3\./, ['cognitive', 'screenreader']],
];
const RAW = Symbol('raw');

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const raw = (html) => ({ [RAW]: true, html });

// Text helpers. x() escapes the text and the values, turns **bold** into <strong> and fills {vars}; values made with raw() are kept as HTML.
export function helpers(t) {
  const x = (key, vars = {}) => {
    const html = esc(t(key)).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    return html.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? (vars[name]?.[RAW] ? vars[name].html : esc(vars[name])) : m));
  };
  const xs = (text) => esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const xp = (key, count, vars = {}) => x(`${key}_${count === 1 ? 'one' : 'other'}`, { count, ...vars });
  return { x, xs, xp };
}

const slugId = (id) => String(id).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
export const hostOf = (url) => { try { return new URL(url).host; } catch { return url; } };
const link = (url, text = url) => `<a class="url" href="${esc(url)}">${esc(text)}</a>`;
const code = (s) => `<code>${esc(s)}</code>`;
// Visible text of an element sometimes comes twice in a row (icon label plus its tooltip): show it once.
const once = (text) => { const h = text.length / 2; return Number.isInteger(h) && h > 0 && text.slice(0, h) === text.slice(h) ? text.slice(0, h) : text; };
// A label such as "Not applicable (to be confirmed)" goes on two lines: the main words, then the note smaller and in italics.
const chipLabel = (label) => { const m = /^(.+?)\s+(\(.+\))$/.exec(label); return m ? `${esc(m[1])}<small>${esc(m[2])}</small>` : esc(label); };
export const chip = (verdict, label, symbol = SYMBOLS[verdict]) => `<span class="v v-${verdict}"><b aria-hidden="true">${symbol}</b> <span class="v-t">${chipLabel(label)}</span></span>`;
// Bold for the key data of a plain sentence: numbers and the names of the files and standards it talks about.
const boldKey = (text) => esc(text).replace(/(\d[\d.,]*|sitemap|robots\.txt|hreflang|--[a-z-]+)/gi, '<strong>$1</strong>');

// The relative image paths the report refers to (screenshots and thumbnails), found anywhere in the manual checks.
export function collectImagePaths(analysis) {
  const found = new Set();
  const walk = (value) => {
    if (typeof value === 'string') { if (/^(screenshots|images)\/[^/]+\.(png|jpe?g)$/i.test(value)) found.add(value); }
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  for (const c of analysis.manual.checks) walk(c.assist?.evidence);
  return [...found];
}

// Reads the images from the report folder. Embedded as data URIs if the total is small enough; otherwise the report keeps
// relative paths to the folder (and the CLI warns). Returns { map, embedded, bytes, missing }.
export async function loadImages(outDir, paths, limit = EMBED_LIMIT_BYTES) {
  const files = [];
  let bytes = 0;
  for (const rel of paths) {
    try {
      const buffer = await readFile(path.join(outDir, rel));
      files.push([rel, buffer]);
      bytes += buffer.length;
    } catch { /* missing file: the report shows no image */ }
  }
  const embedded = bytes <= limit;
  const mime = (rel) => (/\.png$/i.test(rel) ? 'image/png' : 'image/jpeg');
  const map = new Map(files.map(([rel, buffer]) => [rel, embedded ? `data:${mime(rel)};base64,${buffer.toString('base64')}` : rel]));
  return { map, embedded, bytes, missing: paths.length - files.length };
}

export function buildReportHtml(data, analysis, t, { images = new Map(), auditor = '' } = {}) {
  const { x, xs, xp } = helpers(t);
  const host = hostOf(data.url);
  const analysed = data.pages.filter((p) => !p.skipped && p.results.some((r) => !r.error));
  const viewports = data.viewports ?? [];
  const viewportsText = viewports.map((v) => viewportLabel(v, t)).join(t('cli.viewports_sep'));
  const date = new Date(data.scannedAt).toLocaleDateString(t.lang === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'long' });
  const { findings, startHere, manual, matrix, external, weight, beyond } = analysis;
  const findingNo = new Map(findings.map((f, i) => [f.id, i + 1]));
  const img = (rel) => images.get(rel) ?? null;

  const figure = (rel, alt, cls = '') => {
    const src = img(rel);
    return src ? `<figure class="${cls}"><img class="captura" src="${esc(src)}" alt="${esc(alt)}" loading="lazy"></figure>` : '';
  };
  const section = (id, n, title, body) => `
  <section class="bloque" id="${id}" aria-labelledby="h-${id}">
    <div class="contenedor">
      <header><span class="n" aria-hidden="true">${String(n).padStart(2, '0')}</span><h2 id="h-${id}">${esc(title)}</h2></header>
      ${body}
    </div>
  </section>`;
  const tags = (list) => `<ul class="etiquetas" aria-label="${esc(t('report.classification'))}">${list.join('')}</ul>`;
  const tag = (html, strong = false) => `<li class="etiqueta${strong ? ' fuerte' : ''}">${html}</li>`;
  const bars = (level) => `<span class="nivel" aria-hidden="true">${LEVELS.slice().reverse().map((l, i) => `<i${i < LEVELS.length - LEVELS.indexOf(level) ? '' : ' class="off"'}></i>`).join('')}</span>`;
  const scopeKind = (f) => (f.scope ? t(`report.scope_kind.${f.scope}`) : '');

  // ---- Header and navigation
  const header = `
<header class="cabecera">
  <div class="contenedor">
    <div class="marca">
      ${LOGO_SVG}
    </div>
    <p class="eyebrow">${esc(t('report.eyebrow'))}</p>
    <h1>${esc(host)}</h1>
    <p class="meta">${esc(date)} · ${esc(t.plural('report.pages_count', analysed.length))} · ${esc(viewportsText)} · ${esc(t(`report.depth.${data.depth ?? 'full'}`))}</p>
    <div class="limites" role="note" aria-labelledby="limites-t">
      <span class="dot" aria-hidden="true"></span>
      <div>
        <strong id="limites-t">${esc(t('report.limits_title'))}</strong>
        <p>${esc(t('cli.limits_1'))} ${esc(t('cli.limits_2'))}</p>
      </div>
    </div>
  </div>
</header>`;
  const sections = ['resumen', 'empezar', 'hallazgos', 'mas-alla', 'manuales', 'matriz', 'no-auditado', 'peso', 'metodologia'];
  const nav = `
<nav class="secciones" aria-label="${esc(t('report.nav_label'))}">
  <div class="contenedor"><ul>${sections.map((id) => `<li><a href="#${id}">${esc(t(`report.nav.${id}`))}</a></li>`).join('')}</ul></div>
</nav>`;

  // ---- 1. Summary
  const sample = data.sample ?? {};
  const methodLine = data.mode === 'page' ? 'report.summary_page' : data.mode === 'urls' ? 'report.summary_urls' : sample.sitemapFound ? 'report.summary_sitemap' : 'report.summary_menu';
  const pagesPhrase = t.plural('report.pages_count', analysed.length);
  const warnLines = [];
  let flatNote = null;
  if (data.mode === 'site') {
    warnLines.push(sample.sitemapFound ? t('cli.sitemap_found', { count: sample.candidates, files: sample.sitemaps?.length ?? 0 }) : t('cli.no_sitemap', { count: sample.candidates }));
    warnLines.push(sample.robots === 'respected' ? t('cli.robots_respected') : t('cli.robots_ignored'));
  }
  for (const w of sample.warnings ?? []) {
    if (w.code === 'no-sitemap') continue;
    if (w.code === 'mandatory-limit') {
      const names = w.detail.map((k) => (k === 'not-found' ? t('reason.not-found') : t(`reason.mandatory.${k}`))).join(', ');
      warnLines.push(t.plural('warn.mandatory-limit', w.detail.length, { pages: names }));
    } else if (w.code === 'flat-urls') flatNote = t('warn.flat-urls');
    else warnLines.push(w.code === 'mandatory-missing' ? t(`warn.mandatory-missing.${w.detail}`) : t(`warn.${w.code}`, { url: w.url ?? '', detail: w.detail ?? '' }));
  }
  const pageOutcome = (page) => {
    if (page.skipped) return t(`skip.${page.skipped.code}`, { target: page.skipped.target ?? '' });
    if (page.results.every((r) => r.error)) return t('cli.viewport_failed_short', { reason: errorReason(page.results[0].error, t) });
    const own = analysis.pageFindings.filter((f) => f.page === page.url).length;
    return own ? t.plural('cli.page_findings', own, { total: own }) : t('cli.page_no_findings');
  };
  const pageList = `<ol class="lista-paginas">${data.pages.map((p) => {
    const own = analysis.pageFindings.filter((f) => f.page === p.url).length;
    const failed = p.skipped || p.results.every((r) => r.error);
    const reasonTags = p.reasons.map((r) => `<li class="etiqueta">${esc(reasonText(r, t))}</li>`).join('');
    const outcomeTag = failed ? '' : own ? `<li class="etiqueta hallazgos">${esc(t.plural('cli.page_findings', own, { total: own }))}</li>` : `<li class="etiqueta">${esc(t('cli.page_no_findings'))}</li>`;
    return `<li>${link(p.url)}<ul class="etiquetas" aria-label="${esc(t('report.page_tags'))}">${reasonTags}${outcomeTag}</ul>${failed ? `<p class="meta">${esc(pageOutcome(p))}</p>` : ''}</li>`;
  }).join('')}</ol>`;
  const byLevel = analysis.summary.byLevel;
  const templates = (analysis.summary.byScope.global ?? 0) + (analysis.summary.byScope.type ?? 0);
  const counts = matrix.counts;
  const datoBoxes = VERDICTS.map((v) => `<li class="dato">${chip(v, t(`matrix.verdict.${v}`))}<b data-count="${v}">${counts[v]}</b><small>${esc(t(`report.matrix_caption.${v}`))}</small></li>`).join('');
  const eyeIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const alertIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9.25"/><path d="M12 7.5v5.5"/><circle cx="12" cy="16.6" r=".6" fill="currentColor"/></svg>';
  const summary = section('resumen', 1, t('report.nav.resumen'), `
      <p class="lectura">${x(methodLine, { pages: pagesPhrase, viewports: viewportsText })}<br><em>${esc(t('report.summary_note'))}</em></p>
      ${findings.length ? `<ul class="cifras" aria-label="${esc(t('report.by_impact'))}">
        ${LEVELS.map((l) => `<li><b>${byLevel[l]}</b><span>${esc(t(`report.level_plural.${l}`))}</span></li>`).join('')}
        ${templates ? `<li><b>${templates}</b><span>${esc(t('report.fix_once'))}</span></li>` : ''}
      </ul>` : `<p class="lectura">${esc(t('report.no_findings'))}</p>`}
      <div class="resumen-datos">
        <h3>${esc(t('report.matrix_summary'))}</h3>
        <ul class="datos" aria-label="${esc(t('report.by_verdict'))}">${datoBoxes}</ul>
        <p class="aviso" role="note" data-incomplete${matrix.incomplete ? '' : ' hidden'}>${alertIcon}<span>${x('report.incomplete', { count: raw(`<span data-count="pending">${counts.pending}</span>`) })}</span></p>
        <p class="aviso suave" role="note" data-complete${matrix.incomplete ? ' hidden' : ''}>${alertIcon}<span>${x('report.complete_check')}</span></p>
      </div>
      <details>
        <summary class="cabecera-seccion">${esc(t('report.sample_summary', { count: data.pages.length }))}</summary>
        ${warnLines.length ? warnLines.map((l) => `<p class="nota-muestra">${boldKey(l)}</p>`).join('') : ''}
        ${flatNote ? `<p class="aviso suave" role="note">${eyeIcon}<span>${esc(flatNote)}</span></p>` : ''}
        <h3 class="sub">${esc(t('report.sample_pages_title'))}</h3>
        ${pageList}
      </details>`);

  // ---- 2. Where to start
  const startItems = startHere.map((f) => {
    const first = findingNo.get(f.ids[0]);
    const e = explain(f.rule, t);
    return `<li>
        <div>
          <h3><a href="#f-${first}">${esc(titleOf(f, t))}</a></h3>
          ${tags([tag(`${bars(f.impact)} ${esc(t(`level.${f.impact}`))}`, true), tag(esc(t(`effort.${f.effort}`))), f.scope ? tag(esc(scopeKind(f))) : ''].filter(Boolean))}
          <p>${esc(scopeText(f, t))}${scopeText(f, t) ? '. ' : ''}${esc(t('report.pages_of', { count: f.pageCount, total: f.totalPages }))}, ${esc(t.plural('report.where_count', f.occurrences))}.</p>
          ${e ? `<p class="meta">${x(`rule.${f.rule}.fix`)}</p>` : ''}
        </div>
      </li>`;
  }).join('');
  const start = section('empezar', 2, t('report.nav.empezar'), findings.length
    ? `<p class="lectura">${x('report.start_intro')}</p><ol class="empezar">${startItems}</ol>`
    : `<p class="lectura">${esc(t('report.no_findings'))}</p>`);

  // ---- 3. Findings
  const affectsText = (f) => {
    const keys = new Set();
    for (const id of f.wcag) for (const [re, list] of AFFECTS) if (re.test(id)) list.forEach((k) => keys.add(k));
    return keys.size ? [...keys].map((k) => t(`report.affects.${k}`)).join(', ') : t('report.affects.generic');
  };
  const findingHtml = (f) => {
    const no = findingNo.get(f.id);
    const e = explain(f.rule, t);
    const example = EXAMPLES[f.rule];
    const help = ruleHelp({ id: f.rule, help: f.help }, t);
    const criteria = f.wcag.length ? `WCAG ${f.wcag.join(' · ')} · ${f.level}` : f.relatedWcag?.length ? `${t('report.related_criteria')} ${f.relatedWcag.join(' · ')}` : '';
    const names = f.wcag.map((id) => wcagName(id, t)).filter((n) => n.name).map((n) => `${n.id} ${n.name}`).join('; ');
    const exampleHtml = (ex) => `<div class="ejemplo"><code class="sel">${esc(ex.selector)}</code><pre>${esc(ex.html)}</pre><span class="meta">${esc(ex.page)}${ex.viewports?.length ? ` · ${esc(ex.viewports.map((v) => viewportLabel(v, t)).join(', '))}` : ''}</span></div>`;
    const examples = f.examples.map(exampleHtml);
    return `
      <article class="hallazgo" id="f-${no}" aria-labelledby="f-${no}-t">
        <p class="eyebrow" style="color:var(--texto-suave)">${esc(t(`level.${f.impact}`))}${f.scope ? ` · ${esc(scopeKind(f))}` : ''}</p>
        <h4 id="f-${no}-t">${esc(titleOf(f, t))}</h4>
        ${tags([
          tag(`${bars(f.impact)} ${esc(t('report.impact'))}: ${esc(t(`level.${f.impact}`))}`, true),
          tag(`${esc(t('report.effort'))}: ${esc(t(`effort.${f.effort}`))}`),
          scopeText(f, t) ? tag(`${esc(t('report.scope'))}: ${esc(scopeText(f, t))}`) : '',
          criteria ? tag(esc(criteria)) : '',
          f.own ? tag(esc(t('report.own_check'))) : '',
        ].filter(Boolean))}
        ${f.impactRaised ? `<p class="meta">${esc(t('cli.raised', { from: t(`level.${f.baseImpact}`), reasons: f.impactReasons.map((r) => t(`raise.${r}`)).join(', ') }))}</p>` : ''}
        ${f.context ? `<p class="meta">${esc(t(`context.${f.context}`))}</p>` : ''}
        ${f.component ? `<p class="meta">${esc(t('cli.component', { selector: f.component }))}</p>` : ''}
        <dl class="ficha">
          <dt>${esc(t('report.what'))}</dt><dd>${e ? x(`rule.${f.rule}.what`) : esc(help)}${names ? `<br><span class="meta">${esc(names)}</span>` : ''}</dd>
          <dt>${esc(t('report.who'))}</dt><dd>${e ? x(`rule.${f.rule}.who`) : esc(affectsText(f))}</dd>
          <dt>${esc(t('report.where'))}</dt><dd>${x('report.where_text', { pages: raw(`<strong>${esc(t('report.pages_of', { count: f.pageCount, total: f.totalPages }))}</strong>`), occurrences: t.plural('report.where_count', f.occurrences) })}</dd>
        </dl>
        <h5>${esc(t('report.how_to_fix'))}</h5>
        <p class="lectura">${e ? x(`rule.${f.rule}.fix`) : esc(t('report.fix_generic', { help }))}${f.helpUrl ? ` <a href="${esc(f.helpUrl)}">${esc(t('report.learn_more'))}</a>` : ''}</p>
        ${example ? `<div class="antes-despues" role="group" aria-label="${esc(t('report.code_example'))}">
          <figure class="antes"><figcaption>${esc(t('report.before'))}</figcaption><pre>${esc(example.before)}</pre></figure>
          <figure class="despues"><figcaption>${esc(t('report.after'))}</figcaption><pre>${esc(example.after)}</pre></figure>
        </div>` : ''}
        ${examples.length ? `<h5>${esc(t('report.examples', { shown: f.examples.length, total: f.occurrences }))}</h5>${examples[0]}` : ''}
        ${examples.length > 1 ? `<details><summary>${esc(t.plural('report.examples_rest', examples.length - 1, { count: examples.length - 1 }))}</summary>${examples.slice(1).join('')}</details>` : ''}
      </article>`;
  };
  // One panel per severity, with a tab selector on top (the script shows the tabs and hides the other panels; without it every panel is visible).
  const levelsWithFindings = LEVELS.filter((level) => findings.some((f) => f.impact === level));
  const groups = `<div class="hallazgos-tabs" data-tabs>
    <div role="tablist" class="gravedad" aria-label="${esc(t('report.severity_tabs'))}" hidden>${levelsWithFindings.map((level, i) => `<button type="button" role="tab" class="gravedad-tab" id="tab-${level}" aria-controls="panel-${level}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${esc(t(`report.level_plural.${level}`))} <span class="cuenta">${findings.filter((f) => f.impact === level).length}</span></button>`).join('')}</div>
    ${levelsWithFindings.map((level) => {
      const list = findings.filter((f) => f.impact === level);
      return `<div role="tabpanel" class="panel-gravedad" id="panel-${level}" aria-labelledby="tab-${level}"><h3 class="grupo">${esc(t(`report.level_plural.${level}`))} <span class="meta">${esc(t.plural('report.findings_count', list.length))}</span></h3>${list.map(findingHtml).join('')}</div>`;
    }).join('')}</div>`;
  const findingsSection = section('hallazgos', 3, t('report.nav.hallazgos'), findings.length ? `<p class="lectura">${x('report.findings_intro')}</p>${groups}` : `<p class="lectura">${esc(t('report.no_findings'))}</p>`);

  // ---- 4. Beyond WCAG
  const cb = analysis.cookieBanner;
  const foreignSheets = Object.values(analysis.components.byPage).some((p) => p.animations?.unreadableSheets > 0);
  const beyondItems = [];
  for (const o of beyond.overlays) {
    beyondItems.push(`<li><strong>${esc(o.kind === 'toolbar' ? `${t('external.kind.overlay')}: ${o.detail}` : o.name)}</strong><br>${x('report.overlay_text')}<br><span class="meta">${esc(t.plural('report.pages_count', o.pageCount))}</span></li>`);
  }
  if (cb) {
    beyondItems.push(cb.found
      ? `<li><strong>${esc(t('component.cookie-banner'))}</strong><br>${esc(t('cli.cookie_found', { pages: cb.pages, total: cb.of, platform: cb.platforms.map((p) => (p === 'generic' ? t('cli.cookie_generic') : p)).join(', ') }))} ${esc(t('cli.cookie_details', { covers: cb.covers, first: cb.firstInTabOrder, closable: cb.closableWithKeyboard, pages: cb.pages }))}</li>`
      : `<li><strong>${esc(t('component.cookie-banner'))}</strong><br>${esc(t('cli.cookie_none'))}</li>`);
  }
  if (foreignSheets) beyondItems.push(`<li>${esc(t('cli.animations_foreign'))}</li>`);
  const beyondSection = section('mas-alla', 4, t('report.nav.mas-alla'), `
      <p class="lectura">${x('report.beyond_intro')}</p>
      ${beyondItems.length ? `<ul class="lista-simple">${beyondItems.join('')}</ul>` : `<p class="vacio">${esc(t('report.beyond_none'))}</p>`}
      <p class="lectura sub-note">${x('report.beyond_manual')}</p>`);

  // ---- 5. Manual checks
  const checkName = (c) => (c.group === 'review' ? t('manual.review.name', { title: reviewTitle(c, t) }) : t(`manual.${c.id}.name`));
  const checkReason = (c) => (c.reason.code === 'detected' ? t.plural('manual.reason.detected', c.reason.count) : t(`manual.reason.${c.reason.code}`));
  const exampleList = (items, render) => `<ul>${items.map((i) => `<li>${render(i)}</li>`).join('')}</ul>`;
  // One sentence per sign: what was found, on which element (the capture goes right after it).
  const sentence = (kind, i) => {
    const element = raw(`${i.text ? `«${esc(once(i.text))}» ` : ''}(${code(i.selector)})`);
    return `<span>${x(`report.ev.focus_sentence_${kind}`, { element, by: i.by ?? '' })}</span>`;
  };
  const evidence = (c) => {
    const a = c.assist;
    if (!a) return '';
    const e = a.evidence;
    let body = '';
    const pagesOnly = (list, detail) => exampleList(list, (p) => `${link(p.url)}${detail ? ` <span class="meta">${esc(detail(p))}</span>` : ''}`);
    switch (c.id) {
      case 'reflow-320':
        body = `<p>${x('report.ev.reflow', { signs: e.signs, checked: e.checked })}</p>` + e.pages.map((p) => `<p>${link(p.url)} <span class="meta">${esc(t('report.ev.scroll_width', { width: p.scrollWidth }))}</span></p>${exampleList(p.offenders, (o) => `${code(o.selector)} <span class="meta">+${o.overshoot}px</span>`)}<div class="capturas">${figure(p.screenshot, t('report.ev.reflow_shot', { url: p.url }), 'ancha')}</div>`).join('');
        break;
      case 'zoom-200': case 'text-spacing': {
        const kind = c.id === 'zoom-200' ? 'zoom' : 'spacing';
        body = `<p>${x(`report.ev.${kind}`, { signs: e.signs, checked: e.checked })}</p>` + e.pages.map((p) => `<p>${link(p.url)}</p>`
          + (p.clipped.length ? `<h5>${esc(t('report.ev.text_clipped'))}</h5>${exampleList(p.clipped, (i) => `${x('report.ev.sentence_clipped', { element: raw(`«${esc(once(i.text))}» (${code(i.selector)})`) })}`)}` : '')
          + (p.overlapped.length ? `<h5>${esc(t('report.ev.text_overlapped'))}</h5>${exampleList(p.overlapped, (i) => `${x('report.ev.sentence_overlapped', { element: raw(`«${esc(once(i.text))}» (${code(i.selector)})`), other: raw(`«${esc(once(i.otherText))}» (${code(i.other)})`) })}`)}` : '')
          + (p.screenshot ? `<div class="capturas">${figure(p.screenshot, t(`report.ev.${kind}_shot`, { url: p.url }), 'ancha')}</div>` : '')).join('');
        break;
      }
      case 'consistency': {
        const places = (list) => list.map((q) => `${t(`report.ev.place.${q.place}`)}: ${q.pages}`).join(' · ');
        body = `<p>${x('report.ev.consistency', { pages: e.pages, order: e.order.length, names: e.names.length, help: e.help.length })}</p>`
          + (e.order.length ? `<h5>${esc(t('report.ev.cons_order'))}</h5>${exampleList(e.order, (o) => `${link(o.url)} <span class="meta">${esc(t('report.ev.cons_order_found', { found: o.found.join(' · ') }))}</span>`)}` : '')
          + (e.names.length ? `<h5>${esc(t('report.ev.cons_names'))}</h5>${exampleList(e.names, (n) => `${code(n.href)} → ${n.names.map((m) => `«${esc(m.text)}» (${m.pages})`).join(', ')}`)}` : '')
          + (e.help.length ? `<h5>${esc(t('report.ev.cons_help'))}</h5>${exampleList(e.help, (h) => `${esc(t(`report.ev.help_kind.${h.kind}`))}: ${esc(places(h.places))}`)}` : '')
          + `<p class="meta">${esc(t('report.ev.cons_ways', { search: e.searchPages, sitemap: e.sitemapPages }))}</p>`;
        break;
      }
      case 'kb-skip-link':
        body = `<p>${x('report.ev.skip', { signs: e.signs, checked: e.checked })}</p>` + pagesOnly(e.pages, (p) => t(`report.ev.skip_status.${p.status}`));
        break;
      case 'kb-no-traps':
        body = `<p>${x('report.ev.traps', { signs: e.signs, checked: e.checked })}</p>` + pagesOnly(e.pages, (p) => t('report.ev.trap_detail', { elements: p.elements, period: p.period }));
        break;
      case 'kb-focus-visible':
        body = `<p>${x('report.ev.focus', { invisible: e.invisibleCount, covered: e.coveredCount, offscreen: e.offscreenCount ?? 0, tested: e.tested })}</p>`
          + (e.invisible.length ? `<h5>${esc(t('report.ev.focus_invisible'))}</h5>${exampleList(e.invisible, (i) => `${sentence('invisible', i)} <span class="meta">${esc(i.url)}</span>${i.screenshots ? `<div class="capturas">${figure(i.screenshots.withoutFocus, t('report.ev.without_focus', { selector: i.selector }))}${figure(i.screenshots.withFocus, t('report.ev.with_focus', { selector: i.selector }))}</div>` : ''}`)}` : '')
          + (e.covered.length ? `<h5>${esc(t('report.ev.focus_covered'))}</h5>${exampleList(e.covered, (i) => `${sentence('covered', i)} <span class="meta">${esc(i.url)}</span>${i.screenshot ? `<div class="capturas">${figure(i.screenshot, t('report.ev.covered_shot', { selector: i.selector }), 'ancha')}</div>` : ''}`)}` : '')
          + ((e.offscreen ?? []).length ? `<h5>${esc(t('report.ev.focus_offscreen'))}</h5>${exampleList(e.offscreen, (i) => `${sentence('offscreen', i)} <span class="meta">${esc(i.url)}</span>`)}` : '')
          + (e.weakCount ? `<p class="meta">${esc(t.plural('report.ev.weak', e.weakCount))}</p>` : '');
        break;
      case 'kb-no-context-change':
        body = `<p>${x('report.ev.context', { signs: e.signs, checked: e.checked })}</p>` + pagesOnly(e.pages, (p) => t('report.ev.context_detail', { from: p.from ?? '', to: p.to ?? '' }));
        break;
      case 'kb-tab-walk':
        body = `<p>${esc(t('assist.detail.walked', { pages: e.checked }))}</p>` + pagesOnly(e.pages, (p) => t('report.ev.walk_detail', { presses: p.presses, reached: p.reached, focusables: p.focusables }));
        break;
      case 'alt-quality':
        body = `<p>${x('report.ev.alt', { flagged: e.flagged, images: e.images })}</p><p class="meta">${esc(Object.entries(e.byFlag).filter(([, n]) => n).map(([k, n]) => `${t(`report.ev.alt_flag.${k}`)}: ${n}`).join(' · '))}</p>`
          + exampleList(e.examples, (i) => `${i.thumb && img(i.thumb) ? `<img class="miniatura-img" src="${esc(img(i.thumb))}" alt="">` : ''}${i.alt ? `alt «${esc(i.alt)}»` : esc(t('report.ev.no_alt'))} <span class="meta">${esc(i.flags.map((k) => t(`report.ev.alt_flag.${k}`)).join(', '))}</span><br>${code(i.selector ?? i.src ?? '')}`);
        break;
      case 'link-purpose':
        body = `<p>${x('report.ev.links', { generic: e.generic, ambiguous: e.ambiguous, empty: e.empty })}</p>` + exampleList(e.examples, (k) => `«${esc(k.text || t('report.ev.no_text'))}» → ${code(k.href ?? '')}`);
        break;
      case 'headings-outline':
        body = `<p>${x('report.ev.headings', { skipped: e.skipped, empty: e.empty, noh1: e.pagesWithoutH1Count })}</p>` + exampleList(e.examples, (h) => `h${h.level} «${esc(h.text)}» <span class="meta">${esc(h.skipped ? t('report.ev.level_skip') : t('report.ev.empty_heading'))}</span>`)
          + (e.pagesWithoutH1.length ? `<h5>${esc(t('report.ev.no_h1'))}</h5>${pagesOnly(e.pagesWithoutH1.map((url) => ({ url })))}` : '');
        break;
      default: return '';
    }
    return `<div class="evidencia">${body}</div>`;
  };
  const checklist = (c) => {
    const key = `manual.${c.group === 'review' ? 'review' : c.id}.steps`;
    return `<details class="checklist" style="grid-column:1/-1"><summary>${esc(t('report.checklist'))}</summary><ul>${t(key).split('\n').map((step) => `<li>${xs(step)}</li>`).join('')}</ul></details>`;
  };
  // What the tool proposes for a check: a failure (it found signs), "no signs" (it found none, which proves nothing) or "needs your review".
  // It never proposes that something meets the criterion: only the person can confirm that.
  const proposalOf = (c) => (c.group === 'review' ? 'review' : c.assist?.verdict === 'signs' ? 'fail' : c.assist?.verdict === 'no-signs' ? 'no-signs' : 'review');
  const decisionBlock = (c) => {
    const proposal = proposalOf(c);
    const radios = ['fail', 'pass', 'na', 'pending'].map((v) => `<label><input type="radio" name="dec-${slugId(c.id)}" value="${v}" data-decision="${esc(c.id)}"> ${esc(t(`report.decision.${v}`))}</label>`).join('');
    return `<div class="propuesta" data-proposal="${proposal}" style="grid-column:1/-1">
            <p><strong>${esc(t('report.proposal.label'))}</strong> <span class="prop prop-${proposal}">${esc(t(`report.proposal.${proposal}`))}</span> ${esc(t(`report.proposal.reason_${proposal}`))}</p>
            <div class="decision-fila">
              <div class="botones-decision">
                ${proposal === 'review' ? '' : `<button type="button" data-confirm="${esc(c.id)}">${esc(t('report.confirm'))}</button>`}
                <button type="button" class="cambiar-boton" data-change="${esc(c.id)}" aria-expanded="false" aria-controls="cambiar-${slugId(c.id)}">${esc(t('report.change'))}<span aria-hidden="true">+</span></button>
              </div>
              <span class="veredicto-decidido" data-decision-text="${esc(c.id)}" role="status"></span>
            </div>
            <fieldset class="cambiar-panel" id="cambiar-${slugId(c.id)}" hidden><legend class="sr-only">${esc(t('report.decision_for', { name: checkName(c) }))}</legend>${radios}</fieldset></div>`;
  };
  const checkHtml = (c, sessionPages = []) => {
    const id = `c-${slugId(c.id)}`;
    const a = c.assist;
    const [verdict, symbol] = a ? ASSIST_CHIP[a.verdict] : [];
    const vars = c.group === 'review' ? { title: reviewTitle(c, t), count: c.occurrences } : {};
    const meta = [c.wcag.length ? `WCAG ${c.wcag.join(' · ')}` : '', checkReason(c)].filter(Boolean).join(' · ');
    const reviewExamples = c.examples ? `<div class="evidencia"><h5>${esc(t('report.ev.review_elements'))}</h5>${c.examples.map((ex) => `<div class="ejemplo"><code class="sel">${esc(ex.selector)}</code><pre>${esc(ex.html)}</pre></div>`).join('')}</div>` : '';
    return `
        <article class="comprobacion" id="${id}" data-signs="${a?.verdict === 'signs'}" data-check-id="${esc(c.id)}" aria-labelledby="${id}-t">
          <h4 id="${id}-t"><label><input type="checkbox" data-check="${esc(c.id)}"> ${esc(checkName(c))}</label></h4>
          ${a ? chip(verdict, t(`assist.verdict.${a.verdict}`), symbol) : '<span></span>'}
          <p class="meta">${esc(meta)}</p>
          ${decisionBlock(c)}
          ${c.wcag.length ? `<p class="matriz-enlace"><span class="meta">${esc(t('report.in_matrix'))}</span> ${c.wcag.map((w) => `<a href="#m-${slugId(w)}" data-crit="${esc(w)}">${esc(w)}<span data-crit-state></span></a>`).join(' ')}</p>` : ''}
          <div class="lectura" style="grid-column:1/-1"><p><strong>${esc(t('report.check_do'))}</strong> ${esc(t(`manual.${c.group === 'review' ? 'review' : c.id}.do`, vars))}</p><p><strong>${esc(t('report.check_expect'))}</strong> ${esc(t(`manual.${c.group === 'review' ? 'review' : c.id}.expect`, vars))}</p></div>
          ${checklist(c)}
          ${evidence(c)}${reviewExamples}
          ${c.pages.length && c.pages.length !== sessionPages.length ? `<details style="grid-column:1/-1"><summary>${esc(t('report.check_pages', { count: c.pages.length }))}</summary><ul class="lista-simple">${c.pages.map((u) => `<li>${link(u)}</li>`).join('')}</ul></details>` : ''}
        </article>`;
  };
  // One block per work session: its pages are listed once, and its checks go inside.
  const renderGroups = (list) => SESSIONS.filter((s) => list.some((c) => c.session === s)).map((s) => {
    const inSession = list.filter((c) => c.session === s);
    const pages = manual.bySession?.[s]?.pages ?? [];
    return `<section class="sesion" aria-labelledby="ses-${s}"><h3 class="grupo-manual" id="ses-${s}">${esc(t(`manual.session.${s}`))} <span class="meta">${esc(t.plural('report.checks_count', inSession.length))}</span></h3>
      <p class="lectura">${esc(t(`manual.session_need.${s}`))}</p>
      ${pages.length ? `<details class="paginas-sesion"><summary>${esc(t('report.session_pages', { count: pages.length }))}</summary><ul class="lista-simple">${pages.map((u) => `<li>${link(u)}</li>`).join('')}</ul></details>` : ''}
      ${inSession.map((c) => checkHtml(c, pages)).join('')}</section>`;
  }).join('');
  const isClean = (c) => c.assist?.verdict === 'no-signs';
  const openChecks = manual.checks.filter((c) => !isClean(c));
  const cleanChecks = manual.checks.filter(isClean);
  const hasSigns = manual.checks.some((c) => c.assist?.verdict === 'signs');
  const manualSection = section('manuales', 5, t('report.nav.manuales'), `
      ${manual.depth === 'quick' ? `<p class="aviso suave" role="note">${alertIcon}<span>${esc(t('cli.manual_quick', { count: manual.checks.length, omitted: manual.omitted }))}</span></p>` : ''}
      <div class="lectura intro-manual">
        <p>${x('report.manual_intro_1', { count: manual.checks.length })}</p>
        <p>${x('report.manual_intro_2')}</p>
      </div>
      <div class="herramientas">
        <button type="button" id="iniciar-revision">${esc(t('report.review.start'))}</button>
        <label class="interruptor"><input type="checkbox" id="pasar-matriz" checked> ${esc(t('report.sync_matrix'))}</label>
        <label class="interruptor"><input type="checkbox" id="solo-indicios"${hasSigns ? '' : ' disabled'}> ${esc(t('report.filter_signs'))}</label>
        <span class="meta" id="cuenta-filtro" role="status"></span>
      </div>
      ${renderGroups(openChecks)}
      ${cleanChecks.length ? `<details class="plegable" id="sin-indicios"><summary>${esc(t.plural('report.clean_checks', cleanChecks.length, { count: cleanChecks.length }))}</summary><div class="cuerpo-plegado">${renderGroups(cleanChecks)}</div></details>` : ''}`);

  // Review mode: one check at a time (the content is built by report.js from the checks above).
  const reviewDialog = `<dialog id="revision" aria-labelledby="rev-titulo" class="revision">
  <div class="rev-cabecera"><h2 id="rev-titulo">${esc(t('report.review.title'))}</h2><span class="meta" id="rev-sesion"></span>
    <span class="meta" id="rev-contador"></span><button type="button" id="rev-salir" class="secundario">${esc(t('report.review.close'))}</button></div>
  <div class="rev-progreso"><progress id="rev-barra" value="0" max="1" aria-label="${esc(t('report.review.progress_label'))}"></progress><span class="meta" id="rev-hechas" role="status"></span></div>
  <div class="rev-cuerpo">
    <section class="rev-prueba" aria-labelledby="rev-prueba-t" tabindex="0"><h3 id="rev-prueba-t">${esc(t('report.review.evidence'))}</h3><div id="rev-prueba"></div></section>
    <section class="rev-decision" aria-labelledby="rev-decision-t"><h3 id="rev-decision-t"></h3><div id="rev-decision"></div></section>
  </div>
  <p class="meta rev-atajos">${esc(t('report.review.shortcuts'))}</p>
</dialog>`;

  // ---- 6. Coverage matrix
  const originText = (row) => {
    const parts = [];
    const links = (ids) => ids.map((id) => { const f = findings.find((k) => k.id === id); return f ? `<a href="#f-${findingNo.get(id)}">${esc(titleOf(f, t))}</a>` : ''; }).filter(Boolean).join(', ');
    if (row.sources.findings.length) parts.push(x('report.origin_fail', { list: raw(links(row.sources.findings)) }));
    if (row.sources.related.length) parts.push(x('report.origin_related', { list: raw(links(row.sources.related)) }));
    if (row.sources.assisted.length) parts.push(x('report.origin_assisted', { list: row.sources.assisted.map((id) => t(`manual.${id}.name`)).join(', ') }));
    if (row.sources.checks.length) parts.push(x('report.origin_checks', { list: raw(row.sources.checks.map((id) => `<a href="#c-${slugId(id)}">${esc(t(`manual.${id}.name`))}</a>`).join(', ')) }));
    if (!parts.length) parts.push(esc(row.verdict === 'na' ? t('report.origin_na') : t('report.origin_none')));
    return parts.join('<br>');
  };
  const rowHtml = (row) => {
    const n = wcagName(row.id, t);
    const options = VERDICTS.map((v) => `<option value="${v}"${v === row.verdict ? ' selected' : ''}>${esc(t(`matrix.verdict.${v}`))}</option>`).join('');
    return `<tr id="m-${slugId(row.id)}">
          <th scope="row" class="crit"><span class="hecho" data-done-for="${row.id}"></span>${esc(row.id)} <small>${esc(n.name ?? '')} · ${esc(row.level)} · ${esc(t(`matrix.automation.${row.automation}`))}</small></th>
          <td><span data-chip="${row.id}">${chip(row.verdict, t(`matrix.verdict.${row.verdict}`))}</span>
            <div class="edicion"><label class="meta" for="v-${slugId(row.id)}">${esc(t('report.verdict_for', { id: row.id }))}</label><select id="v-${slugId(row.id)}" data-criterion="${row.id}"${row.sources.findings.length || row.sources.related.length ? ' data-locked="true"' : ''}>${options}</select></div></td>
          <td>${originText(row)}</td>
          <td><div class="edicion"><label class="meta" for="n-${slugId(row.id)}">${esc(t('report.note_for', { id: row.id }))}</label><input type="text" id="n-${slugId(row.id)}" data-note="${row.id}"></div><span class="solo-lectura" data-note-text="${row.id}"></span></td>
        </tr>`;
  };
  const tableHtml = (list, capId, caption, hidden = false) => `<div class="tabla" tabindex="0" role="region" aria-labelledby="${capId}">
        <table>
          <caption id="${capId}"${hidden ? ' class="sr-only"' : ''}>${esc(caption)}</caption>
          <thead><tr><th scope="col">${esc(t('report.col_criterion'))}</th><th scope="col">${esc(t('report.col_verdict'))}</th><th scope="col">${esc(t('report.col_origin'))}</th><th scope="col">${esc(t('report.col_note'))}</th></tr></thead>
          <tbody>${list.map(rowHtml).join('')}</tbody>
        </table>
      </div>`;
  const naRows = matrix.criteria.filter((r) => r.verdict === 'na');
  const mainRows = matrix.criteria.filter((r) => r.verdict !== 'na');
  const matrixSection = section('matriz', 6, t('report.nav.matriz'), `
      <p class="lectura" style="margin-bottom:var(--e-6)">${x('report.matrix_intro')}</p>
      <div class="herramientas edicion">
        <button type="button" id="exportar">${esc(t('report.export'))}</button>
        <label class="boton secundario" for="importar">${esc(t('report.import'))}</label>
        <input id="importar" type="file" accept="application/json" class="sr-only">
      </div>
      <p class="meta" id="io-status" role="status"></p>
      <div class="herramientas"><label class="interruptor"><input type="checkbox" id="version-final"> ${esc(t('report.final_mode'))}</label><button type="button" id="exportar-resumen">${esc(t('report.export_summary'))}</button></div>
      ${tableHtml(mainRows, 'cap-matriz', t('report.matrix_caption_table', { count: mainRows.length }))}
      ${naRows.length ? `<details class="plegable" id="criterios-na"><summary>${esc(t('report.na_fold', { count: naRows.length }))}</summary><div class="cuerpo-plegado">${tableHtml(naRows, 'cap-matriz-na', t('report.na_caption'), true)}</div></details>` : ''}`);

  // ---- 7. Not audited
  const visible = external.thirdParty.filter((p) => p.visible);
  const background = external.thirdParty.filter((p) => !p.visible);
  const st = external.statement;
  const thirdTable = visible.length ? `<div class="tabla" tabindex="0" role="region" aria-labelledby="cap-terceros"><table class="compacta"><caption id="cap-terceros">${esc(t('report.third_caption'))}</caption><thead><tr><th scope="col">${esc(t('report.col_name'))}</th><th scope="col">${esc(t('report.col_type'))}</th><th scope="col">${esc(t('report.col_pages'))}</th><th scope="col">${esc(t('report.col_domains'))}</th></tr></thead><tbody>${visible.map((p) => `<tr><th scope="row">${esc(p.name)}</th><td>${esc(t(`external.kind.${p.kind}`))}</td><td class="num">${p.pageCount}</td><td>${esc(p.domains.join(', '))}</td></tr>`).join('')}</tbody></table></div>` : `<p class="vacio">${esc(t('cli.third_none'))}</p>`;
  const statementHtml = st.found
    ? `<p>${x('report.statement_found', { url: raw(link(st.url)) })}</p><p class="meta">${esc(t(`cli.statement_contact_${st.contact === true ? 'yes' : st.contact === false ? 'no' : 'unknown'}`).trim())}</p>`
    : `<p>${esc(t('cli.statement_none'))}</p>${st.missingFromSample ? `<p class="meta">${esc(t('cli.statement_not_sampled').trim())}</p>` : ''}`;
  const notAudited = section('no-auditado', 7, t('report.nav.no-auditado'), `
      <p class="lectura">${x('report.not_audited_intro')}</p>
      <h3 class="sub">${esc(t('report.third_title'))}</h3>
      <p class="lectura">${esc(t('report.third_intro'))}</p>
      ${thirdTable}
      ${background.length ? `<details><summary>${esc(t('report.third_background', { count: background.length }))}</summary><ul class="lista-simple">${background.map((p) => `<li>${esc(p.name)} <span class="meta">${esc(p.domains.join(', '))}</span></li>`).join('')}</ul></details>` : ''}
      <h3 class="sub">${esc(t('report.docs_title'))}</h3>
      ${external.documents.length ? `<ul class="lista-simple">${external.documents.map((d) => `<li>${link(d.url, d.text || d.url)}<br><span class="meta">${esc(t('report.docs_found_on'))} ${d.foundOn.map((u) => link(u)).join(', ')}</span></li>`).join('')}</ul>` : `<p class="vacio">${esc(t('report.docs_none'))}</p>`}
      <h3 class="sub">${esc(t('report.statement_title'))}</h3>
      ${statementHtml}`);

  // ---- 8. Page weight
  const weightViewports = Object.entries(weight.summary);
  const rec = weight.recommendations;
  const sizeList = (items, render) => `<details><summary>${esc(t('report.examples_list'))}</summary><ul class="lista-simple">${items.map((i) => `<li>${render(i)}</li>`).join('')}</ul></details>`;
  const weightHtml = weightViewports.length ? `
      <p class="lectura">${x('report.weight_intro')}</p>
      <ul class="cifras" aria-label="${esc(t('report.weight_label'))}">
        ${weightViewports.map(([v, s]) => `<li><b>${esc(formatBytes(s.averageBytes, t))}</b><span>${esc(t('report.weight_avg', { viewport: viewportLabel(v, t) }))}<br>${esc(t('report.weight_max', { size: formatBytes(s.max.bytes, t) }))} ${link(s.max.url)}</span></li>`).join('')}
      </ul>
      <h3 class="sub">${esc(t('report.recommendations'))}</h3>
      ${!rec.legacyImages.count && !rec.oversizedImages.count && !rec.heavyThirdPartyScripts.length ? `<p class="vacio">${esc(t('report.weight_no_recs'))}</p>` : ''}
      ${rec.legacyImages.count ? `<p>${esc(t('cli.weight_rec_legacy', { count: rec.legacyImages.count }).trim())}</p>${sizeList(rec.legacyImages.examples, (i) => `${link(i.url)} <span class="meta">${esc(formatBytes(i.bytes, t))}</span>`)}` : ''}
      ${rec.oversizedImages.count ? `<p>${esc(t('cli.weight_rec_oversized', { count: rec.oversizedImages.count }).trim())}</p>${sizeList(rec.oversizedImages.examples, (i) => `${link(i.url)} <span class="meta">${esc(t('report.weight_oversized', { natural: i.naturalWidth, shown: i.shownWidth, size: formatBytes(i.bytes, t) }))}</span>`)}` : ''}
      ${rec.heavyThirdPartyScripts.length ? `<p>${esc(t('cli.weight_rec_scripts', { domains: rec.heavyThirdPartyScripts.map((h) => h.domain).join(', ') }).trim())}</p>` : ''}
      ${weight.thirdParty.length ? `<details><summary>${esc(t('report.weight_third_title'))}</summary><div class="tabla" tabindex="0" role="region" aria-labelledby="cap-w3"><table class="compacta"><caption id="cap-w3" class="sr-only">${esc(t('report.weight_third_title'))}</caption><thead><tr><th scope="col">${esc(t('report.col_domain'))}</th><th scope="col" class="num">${esc(t('report.col_size'))}</th><th scope="col" class="num">${esc(t('report.col_requests'))}</th><th scope="col" class="num">${esc(t('report.col_pages'))}</th></tr></thead><tbody>${weight.thirdParty.slice(0, 15).map((p) => `<tr><th scope="row">${esc(p.domain)}</th><td class="num">${esc(formatBytes(p.bytes, t))}</td><td class="num">${p.requests}</td><td class="num">${p.pages}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
      <details><summary>${esc(t('report.weight_pages_title', { count: weight.pages.length }))}</summary><div class="tabla" tabindex="0" role="region" aria-labelledby="cap-wp"><table class="compacta"><caption id="cap-wp" class="sr-only">${esc(t('report.weight_pages_title', { count: weight.pages.length }))}</caption><thead><tr><th scope="col">${esc(t('report.col_page'))}</th><th scope="col">${esc(t('report.col_viewport'))}</th><th scope="col" class="num">${esc(t('report.col_size'))}</th><th scope="col" class="num">${esc(t('report.col_requests'))}</th><th scope="col" class="num">${esc(t('report.col_images'))}</th><th scope="col" class="num">${esc(t('report.col_scripts'))}</th><th scope="col" class="num">${esc(t('report.col_third'))}</th></tr></thead><tbody>${weight.pages.map((p) => `<tr><th scope="row" class="url">${esc(p.url)}</th><td>${esc(viewportLabel(p.viewport, t))}</td><td class="num">${esc(formatBytes(p.totalBytes, t))}</td><td class="num">${p.requests}</td><td class="num">${esc(formatBytes(p.byType.images.bytes, t))}</td><td class="num">${esc(formatBytes(p.byType.scripts.bytes, t))}</td><td class="num">${esc(formatBytes(p.thirdPartyBytes, t))}</td></tr>`).join('')}</tbody></table></div></details>` : `<p class="vacio">${esc(t('report.weight_none'))}</p>`;
  const weightSection = section('peso', 8, t('report.nav.peso'), weightHtml);

  // ---- 9. Methodology
  const pairs = [
    [t('report.m_tool'), `Less Human, More Human ${version} · ${link(REPO_URL)}`],
    [t('report.m_axe'), esc(data.axeVersion ?? '')],
    [t('report.m_browser'), esc(data.browser ?? '')],
    [t('report.m_viewports'), esc(viewports.map((v) => t(`report.m_viewport.${v}`)).join('; '))],
    [t('report.m_rules'), esc((data.axeTags ?? []).join(', '))],
    [t('report.m_sample'), x(`report.m_sample_${data.mode ?? 'site'}`, { max: sample.maxPages ?? '' }) + (data.mode === 'site' ? ` ${x('report.m_sample_seed', { seed: sample.seed ?? '' })}` : '')],
    [t('report.m_robots'), esc(sample.robots === 'respected' ? t('cli.robots_respected') : t('cli.robots_ignored'))],
    [t('report.m_depth'), esc(t(`report.depth.${data.depth ?? 'full'}`))],
    ...(data.timing ? [[t('report.m_time'), esc(t('cli.time_summary', { actual: durationText(data.timing.actualSeconds, t), estimated: durationText(data.timing.estimatedSeconds, t) }))]] : []),
  ].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('');
  const env = ['browsers', 'readers', 'devices'].map((k) => `<div><label for="env-${k}">${esc(t(`report.env_${k}`))}</label><input type="text" id="env-${k}" data-env="${k}" autocomplete="off"></div>`).join('');
  const methodology = section('metodologia', 9, t('report.nav.metodologia'), `
      <details class="plegable" id="metodologia-detalle"><summary>${esc(t('report.method_fold'))}</summary><div class="cuerpo-plegado">
      <dl class="pares">${pairs}</dl>
      <h3 class="sub">${esc(t('report.env_title'))}</h3>
      <p class="lectura">${esc(t('report.env_intro'))}</p>
      <div class="entorno">${env}</div>
      <h3 class="sub">${esc(t('report.not_covered_title'))}</h3>
      <ul class="lista-simple">${[1, 2, 3, 4, 5, 6].map((n) => `<li>${x(`report.not_covered_${n}`)}</li>`).join('')}</ul>
      </div></details>`);

  const footer = `
<footer class="pie"><div class="contenedor"><p>${FOOTER_HTML}.</p><p><a class="cta-repo" href="${REPO_URL}">${GITHUB_ICON}<span>${esc(t('report.repository'))}</span></a> · <a href="${esc(t('guide.url'))}">${esc(t('report.guide'))}</a></p></div></footer>`;

  const clientData = {
    url: data.url, scannedAt: data.scannedAt,
    verdicts: Object.fromEntries(VERDICTS.map((v) => [v, { symbol: SYMBOLS[v], label: t(`matrix.verdict.${v}`), html: chipLabel(t(`matrix.verdict.${v}`)) }])),
    auditor,
    checks: manual.checks.map((c) => ({ id: c.id, anchor: `c-${slugId(c.id)}`, name: checkName(c), session: c.session, sessionName: t(`manual.session.${c.session}`), wcag: c.wcag, proposal: proposalOf(c) })),
    text: { review_progress: t('report.review.progress'), review_prev: t('report.review.prev'), review_skip: t('report.review.skip'), review_done: t('report.review.done'), review_none: t('report.review.none'), decided: t('report.decided'), done: t('report.criterion_done'), missing: t('report.matrix_missing'), undecided: t('report.undecided'), decisions: Object.fromEntries(['fail', 'pass', 'na', 'pending'].map((v) => [v, t(`report.decision.${v}`)])), summary_exported: t('report.summary_exported'), showing: t('report.showing'), exported: t('report.exported'), imported: t('report.imported'), import_failed: t('report.import_failed') },
  };
  const json = JSON.stringify(clientData).replace(/</g, '\\u003c');
  // The client summary, ready to be filled in with the person's verdicts and downloaded from the matrix section.
  const summaryTemplate = buildSummaryHtml(data, analysis, t, { mode: 'final', auditor, embedBaseCss: false }).replace(/<\//g, '<\\/');

  return `<!doctype html>
<html lang="${t.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Less Human, More Human (Gorgona Studio)">
<title>${esc(t('report.title', { host }))}</title>
<style>${CSS}</style>
</head>
<body>
<a class="skip" href="#main">${esc(t('report.skip'))}</a>
${header}
${nav}
<main id="main" tabindex="-1">
${summary}
${start}
${findingsSection}
${beyondSection}
${manualSection}
${reviewDialog}
${matrixSection}
${notAudited}
${weightSection}
${methodology}
</main>
${footer}
<script type="application/json" id="lhmh-data">${json}</script>
<script type="text/html" id="summary-template">${summaryTemplate}</script>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
