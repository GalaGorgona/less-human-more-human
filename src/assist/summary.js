// Turns the results of the assisted checks into one verdict per manual check (CLAUDE.md, 8.3).
// Rule: the tool gathers evidence and points at signs. It never says a check passes: the verdicts are
// 'signs' (signs of failure), 'no-signs' (no signs, the person confirms) and 'unable' (could not be checked).

// The checks that exist in quick mode (CLAUDE.md, 5.3 and 8.3).
export const QUICK_GROUPS = ['keyboard', 'zoom'];
export const QUICK_CHECKS = ['alt-quality', 'link-purpose', 'headings-outline', 'form-errors', 'form-on-input'];
export const isEssential = (check) => QUICK_GROUPS.includes(check.group) || QUICK_CHECKS.includes(check.id);

import { analyseConsistency, pageConsistency } from './consistency.js';

const SIGNS = 'signs';
const NO_SIGNS = 'no-signs';
const UNABLE = 'unable';
const MAX_EXAMPLES = 5;

// One verdict and its evidence per assisted check: { id: { verdict, evidence } }. Works from the scan data only.
export function summariseAssist(data) {
  const assist = data.assist ?? {};
  const out = {};

  const reflow = Object.values(assist.reflow ?? {});
  if (reflow.length) {
    const usable = reflow.filter((r) => r.status !== 'unable');
    const bad = usable.filter((r) => r.status === SIGNS);
    out['reflow-320'] = {
      verdict: !usable.length ? UNABLE : bad.length ? SIGNS : NO_SIGNS,
      evidence: { checked: usable.length, signs: bad.length, unable: reflow.length - usable.length, pages: bad.map((r) => ({ url: r.url, scrollWidth: r.scrollWidth, horizontalScroll: r.horizontalScroll, offenders: r.offenders.slice(0, 3), screenshot: r.screenshot })) },
    };
  }

  const zooms = Object.values(assist.zoom ?? {});
  if (zooms.length) {
    const usable = zooms.filter((z) => z.status !== 'unable');
    const pick = (kind) => usable.filter((z) => z[kind].clipped.length || z[kind].overlapped.length);
    const evidenceOf = (kind, shot) => ({ checked: usable.length, unable: zooms.length - usable.length, signs: pick(kind).length, pages: pick(kind).slice(0, MAX_EXAMPLES).map((z) => ({ url: z.url, clipped: z[kind].clipped.slice(0, 4), overlapped: z[kind].overlapped.slice(0, 4), screenshot: z.screenshots?.[shot] ?? null })) });
    out['zoom-200'] = { verdict: !usable.length ? UNABLE : pick('zoom').length ? SIGNS : NO_SIGNS, evidence: evidenceOf('zoom', 'zoom') };
    out['text-spacing'] = { verdict: !usable.length ? UNABLE : pick('spacing').length ? SIGNS : NO_SIGNS, evidence: evidenceOf('spacing', 'spacing') };
  }

  const consistency = analyseConsistency(data.pages.filter((p) => !p.skipped).map(pageConsistency));
  if (consistency.status !== 'unable') {
    out.consistency = { verdict: consistency.status === 'signs' ? SIGNS : NO_SIGNS, evidence: { ...consistency, order: consistency.order, searchPages: consistency.search.length, sitemapPages: consistency.sitemap.length, search: undefined, sitemap: undefined } };
  }

  const walks = Object.values(assist.tab ?? {});
  if (walks.length) {
    const done = walks.filter((w) => w.status === 'done');
    const skipPages = done.filter((w) => w.skip);
    const bySkip = skipPages.filter((w) => w.skip.status !== 'ok' && w.skip.status !== 'unable');
    const pageOf = (w, extra) => ({ url: w.url, ...extra });

    out['kb-skip-link'] = {
      verdict: !skipPages.length || skipPages.every((w) => w.skip.status === 'unable') ? UNABLE : bySkip.length ? SIGNS : NO_SIGNS,
      evidence: { checked: skipPages.length, signs: bySkip.length, pages: bySkip.slice(0, MAX_EXAMPLES).map((w) => pageOf(w, { status: w.skip.status, first: w.skip.first, landmarks: w.skip.landmarks, targetId: w.skip.targetId })) },
    };

    const traps = done.filter((w) => w.trap && w.trap.kind !== 'modal');
    out['kb-no-traps'] = {
      verdict: !done.length ? UNABLE : traps.length ? SIGNS : NO_SIGNS,
      evidence: { checked: done.length, signs: traps.length, pages: traps.map((w) => pageOf(w, { kind: w.trap.kind, period: w.trap.period, elements: w.trap.members.length })), modalCycles: done.filter((w) => w.trap?.kind === 'modal').length },
    };

    const invisible = done.flatMap((w) => w.invisible.map((e) => ({ url: w.url, ...e })));
    const covered = done.flatMap((w) => w.covered.map((e) => ({ url: w.url, ...e })));
    const offscreen = done.flatMap((w) => (w.offscreen ?? []).map((e) => ({ url: w.url, ...e })));
    const tested = done.reduce((n, w) => n + w.tested, 0);
    const inconclusive = done.reduce((n, w) => n + w.inconclusive, 0);
    const weak = done.flatMap((w) => w.weak.map((e) => ({ url: w.url, ...e })));
    out['kb-focus-visible'] = {
      verdict: !done.length ? UNABLE : invisible.length || covered.length || offscreen.length ? SIGNS : tested > 0 && inconclusive / tested > 0.5 ? UNABLE : NO_SIGNS,
      evidence: { tested, inconclusive, invisible: invisible.slice(0, 20), invisibleCount: invisible.length, covered: covered.slice(0, 20), coveredCount: covered.length, offscreen: offscreen.slice(0, 20), offscreenCount: offscreen.length, weakCount: weak.length, weak: weak.slice(0, 10) },
    };

    const changes = done.filter((w) => w.contextChange);
    out['kb-no-context-change'] = {
      verdict: !done.length ? UNABLE : changes.length ? SIGNS : NO_SIGNS,
      evidence: { checked: done.length, signs: changes.length, pages: changes.map((w) => pageOf(w, w.contextChange)) },
    };

    const anySign = traps.length || invisible.length || covered.length || offscreen.length || changes.length;
    out['kb-tab-walk'] = {
      verdict: !done.length ? UNABLE : anySign ? SIGNS : NO_SIGNS,
      evidence: {
        checked: done.length, unable: walks.length - done.length,
        pages: done.map((w) => ({ url: w.url, presses: w.presses, returned: w.returned, limit: w.limit, focusables: w.totalFocusables, reached: w.reached ?? w.sequence.length, first: w.sequence.slice(0, 3).map((s) => s.selector) })),
        signs: { traps: traps.length, invisibleFocus: invisible.length, coveredFocus: covered.length, offscreenFocus: offscreen.length, contextChange: changes.length },
      },
    };
  }

  const lists = data.pages.filter((p) => !p.skipped).map((p) => ({ url: p.url, lists: p.results.find((r) => r.lists)?.lists })).filter((p) => p.lists);
  if (lists.length) {
    const sum = (fn) => lists.reduce((n, p) => n + fn(p.lists), 0);
    const examples = (pick) => lists.flatMap((p) => pick(p.lists).map((e) => ({ page: p.url, ...e }))).slice(0, MAX_EXAMPLES);
    const flaggedImages = sum((l) => l.counts.imagesFlagged);
    out['alt-quality'] = {
      verdict: flaggedImages ? SIGNS : NO_SIGNS,
      evidence: {
        pages: lists.length, images: sum((l) => l.counts.images), flagged: flaggedImages,
        byFlag: Object.fromEntries(['missing', 'filename', 'generic', 'long', 'duplicate'].map((f) => [f, sum((l) => l.images.filter((i) => i.flags.includes(f)).length)])),
        examples: examples((l) => l.images.filter((i) => i.flags.length).map((i) => ({ src: i.src, alt: i.alt, flags: i.flags, thumb: i.thumb ?? null, selector: i.selector }))),
      },
    };
    const bad = sum((l) => l.counts.linksGeneric + l.counts.linksAmbiguous + l.counts.linksEmpty);
    out['link-purpose'] = {
      verdict: bad ? SIGNS : NO_SIGNS,
      evidence: {
        pages: lists.length, links: sum((l) => l.counts.links), generic: sum((l) => l.counts.linksGeneric), ambiguous: sum((l) => l.counts.linksAmbiguous), empty: sum((l) => l.counts.linksEmpty),
        examples: examples((l) => l.links.filter((k) => k.generic || k.ambiguous || k.empty).map((k) => ({ text: k.text, href: k.href, generic: k.generic, ambiguous: k.ambiguous }))),
      },
    };
    const outlineProblems = sum((l) => l.counts.headingsSkipped + l.counts.headingsEmpty + (l.outline.noH1 ? 1 : 0));
    out['headings-outline'] = {
      verdict: outlineProblems ? SIGNS : NO_SIGNS,
      evidence: {
        pages: lists.length, headings: sum((l) => l.counts.headings), skipped: sum((l) => l.counts.headingsSkipped), empty: sum((l) => l.counts.headingsEmpty),
        pagesWithoutH1: lists.filter((p) => p.lists.outline.noH1).map((p) => p.url).slice(0, 20), pagesWithoutH1Count: lists.filter((p) => p.lists.outline.noH1).length,
        examples: examples((l) => l.headings.filter((h) => h.skipped || h.empty).map((h) => ({ level: h.level, text: h.text, skipped: h.skipped, empty: h.empty }))),
      },
    };
  }
  return out;
}

export const ASSISTED_IDS = ['zoom-200', 'text-spacing', 'consistency', 'reflow-320', 'kb-tab-walk', 'kb-skip-link', 'kb-no-traps', 'kb-focus-visible', 'kb-no-context-change', 'alt-quality', 'link-purpose', 'headings-outline'];
