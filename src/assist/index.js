// Runs the assisted checks of a scan and turns their results into one verdict per manual check (CLAUDE.md, 8.3).
// Rule: the tool gathers evidence and points at signs. It never says a check passes: the verdicts are
// 'signs' (signs of failure), 'no-signs' (no signs, the person confirms) and 'unable' (could not be checked).
import { reflowPage } from './reflow.js';
import { zoomPage } from './zoom.js';
import { walkPage, MAX_PRESSES_FULL, MAX_PRESSES_QUICK } from './tabWalk.js';
import { pageSets } from '../manual/generate.js';
export { summariseAssist, ASSISTED_IDS, isEssential } from './summary.js';

export const CONCURRENCY = 2;

async function inPool(items, worker) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
    while (next < items.length) await worker(items[next++]);
  }));
}

// Runs reflow and the walk with Tab. The lists are taken while the pages are analysed.
// quick: only the home page and the critical path, at most 100 key presses.
export async function runAssists({ browser, pages, sample, depth = 'full', shots, onPhase = () => {} }) {
  const data = { pages, sample };
  const sets = pageSets(data);
  const quick = depth === 'quick';
  const analysed = pages.filter((p) => !p.skipped && p.results.some((r) => !r.error)).map((p) => p.url);
  const reflowUrls = quick ? sets.main : analysed;
  const walkUrls = quick ? sets.main : sets.keyboard;
  const out = { depth, reflow: {}, tab: {}, pagesReflow: reflowUrls.length, pagesTab: walkUrls.length, zoom: {}, pagesZoom: sets.main.length };

  onPhase('tab', walkUrls.length);
  await inPool(walkUrls, async (url) => { out.tab[url] = await walkPage(browser, url, { maxPresses: quick ? MAX_PRESSES_QUICK : MAX_PRESSES_FULL, shots }); });
  onPhase('reflow', reflowUrls.length);
  await inPool(reflowUrls, async (url) => { out.reflow[url] = await reflowPage(browser, url, { shots }); });
  onPhase('zoom', sets.main.length);
  await inPool(sets.main, async (url) => { out.zoom[url] = await zoomPage(browser, url, { shots }); });
  out.screenshots = shots?.state.shots ?? 0;
  out.screenshotsSkipped = shots?.state.skippedShots ?? 0;
  return out;
}
