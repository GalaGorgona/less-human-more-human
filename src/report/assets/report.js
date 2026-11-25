// Client script of report.html: saves the person's work in this browser, exports and imports it, and updates the counts.
// Everything that touches localStorage is wrapped in try/catch: the report must work without it.
(() => {
  const data = JSON.parse(document.getElementById('lhmh-data').textContent);
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const KEY = `lhmh:${data.url}`;
  let state = { verdicts: {}, checks: {}, env: {}, decisions: {}, sync: true };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && typeof saved === 'object') state = { verdicts: saved.verdicts ?? {}, checks: saved.checks ?? {}, env: saved.env ?? {}, decisions: saved.decisions ?? {}, sync: saved.sync !== false };
  } catch { /* no storage: the report still works */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ } };

  const chip = (v) => `<span class="v v-${v}"><b aria-hidden="true">${data.verdicts[v].symbol}</b> <span class="v-t">${data.verdicts[v].html}</span></span>`;
  const say = (msg) => { const el = $('#io-status'); if (el) el.textContent = msg; };

  // A "not applicable" nobody has touched is still waiting for a person: it counts as to review.
  function countVerdicts() {
    const counts = { fail: 0, possible: 0, pending: 0, na: 0, pass: 0 };
    for (const select of $$('select[data-criterion]')) {
      const untouched = select.value === 'na' && select.querySelector('option[selected]')?.value === 'na' && !select.dataset.confirmed;
      counts[untouched ? 'pending' : select.value]++;
    }
    return counts;
  }

  function updateCounts() {
    const counts = countVerdicts();
    for (const el of $$('[data-count]')) el.textContent = counts[el.dataset.count];
    const incomplete = counts.pending > 0;
    for (const el of $$('[data-incomplete]')) el.hidden = !incomplete;
    for (const el of $$('[data-complete]')) el.hidden = incomplete;
    paintMatrixLinks();
  }

  // Under each check, the criteria it covers in the matrix with their verdict right now (or how many checks are still undecided).
  function paintMatrixLinks() {
    for (const link of $$('a[data-crit]')) {
      const id = link.dataset.crit;
      const select = $(`select[data-criterion="${id}"]`);
      const out = $('[data-crit-state]', link);
      if (!select || !out) continue;
      const missing = (data.checks ?? []).filter((c) => c.wcag.includes(id) && !decisionOf(c.id)).length;
      const shown = select.dataset.confirmed || !missing ? '' : ` (${data.text.missing.replace('{count}', missing)})`;
      out.textContent = ` · ${select.selectedOptions[0]?.textContent ?? ''}${shown}`;
    }
  }

  // A criterion counts as reviewed when it has a verdict and the person has dealt with it: picked the verdict with the pointer, been in its note
  // field with the keyboard (a note is optional), or written a note. `reviewed` is saved with the verdicts.
  function paintDone(id) {
    const select = $(`select[data-criterion="${id}"]`);
    const note = $(`input[data-note="${id}"]`);
    const mark = $(`[data-done-for="${id}"]`);
    if (!select || !mark) return;
    const done = !!select.dataset.confirmed && (!!state.verdicts[id]?.reviewed || !!note?.value.trim());
    mark.replaceChildren();
    mark.dataset.done = done ? 'true' : 'false';
    if (done) {
      const tick = document.createElement('span');
      tick.setAttribute('aria-hidden', 'true'); tick.textContent = '✓';
      const text = document.createElement('span');
      text.className = 'sr-only'; text.textContent = data.text.done;
      mark.append(tick, text);
    }
  }

  function applyCriterion(id) {
    const select = $(`select[data-criterion="${id}"]`);
    if (!select) return;
    const saved = state.verdicts[id] ?? {};
    if (saved.verdict && data.verdicts[saved.verdict]) select.value = saved.verdict;
    const note = $(`input[data-note="${id}"]`);
    if (note) note.value = saved.note ?? '';
    const readonly = $(`[data-note-text="${id}"]`);
    if (readonly) readonly.textContent = saved.note ?? '';
    const slot = $(`[data-chip="${id}"]`);
    if (slot) slot.innerHTML = chip(select.value);
    paintDone(id);
  }

  for (const select of $$('select[data-criterion]')) {
    if (state.verdicts[select.dataset.criterion]?.verdict) select.dataset.confirmed = '1';
    applyCriterion(select.dataset.criterion);
    let pointer = false;
    select.addEventListener('pointerdown', () => { pointer = true; });
    select.addEventListener('blur', () => { pointer = false; });
    select.addEventListener('change', () => {
      const id = select.dataset.criterion;
      state.verdicts[id] = { ...state.verdicts[id], verdict: select.value, auto: false, ...(pointer ? { reviewed: true } : {}) };
      pointer = false;
      select.dataset.confirmed = '1';
      save(); applyCriterion(id); updateCounts();
    });
  }
  for (const note of $$('input[data-note]')) {
    // Keyboard: arriving at the note field after the verdict is enough, so a note is never required.
    note.addEventListener('focus', () => {
      const id = note.dataset.note;
      const select = $(`select[data-criterion="${id}"]`);
      if (!select?.dataset.confirmed || state.verdicts[id]?.reviewed) return;
      state.verdicts[id] = { ...state.verdicts[id], reviewed: true };
      save(); paintDone(id);
    });
    note.addEventListener('input', () => {
      const id = note.dataset.note;
      state.verdicts[id] = { ...state.verdicts[id], note: note.value };
      save();
      const readonly = $(`[data-note-text="${id}"]`);
      if (readonly) readonly.textContent = note.value;
      paintDone(id);
    });
  }
  for (const box of $$('input[data-check]')) {
    box.checked = !!state.checks[box.dataset.check];
    box.addEventListener('change', () => { state.checks[box.dataset.check] = box.checked; save(); });
  }
  for (const input of $$('input[data-env]')) {
    input.value = state.env[input.dataset.env] ?? '';
    input.addEventListener('input', () => { state.env[input.dataset.env] = input.value; save(); });
  }
  // ---- Decisions on each check (proposal, confirm, change) and what they mean for the matrix.
  // The tool proposes; the person decides. A criterion is "fail" as soon as one of its checks is, and "meets" only when every check
  // that covers it has been decided and none fails. A criterion that axe failed stays failed, and one with related findings is never lowered.
  const checks = data.checks ?? [];
  const byId = Object.fromEntries(checks.map((c) => [c.id, c]));
  const confirmOf = { fail: 'fail', 'no-signs': 'pass' };
  const decisionOf = (id) => state.decisions[id]?.decision ?? null;
  function autoVerdict(criterion, select) {
    const covering = checks.filter((c) => c.wcag.includes(criterion));
    const decisions = covering.map((c) => decisionOf(c.id));
    if (!state.sync) return null;
    if (decisions.includes('fail')) return 'fail';
    if (select.dataset.locked === 'true') return null;
    if (covering.length && decisions.every((d) => d === 'pass' || d === 'na')) return decisions.includes('pass') ? 'pass' : 'na';
    return null;
  }
  function syncCriteria(ids) {
    for (const id of ids) {
      const select = $(`select[data-criterion="${id}"]`);
      if (!select) continue;
      const saved = state.verdicts[id] ?? {};
      if (saved.verdict && saved.auto === false) continue; // the person chose it by hand: keep it
      const auto = autoVerdict(id, select);
      if (auto) { state.verdicts[id] = { ...saved, verdict: auto, auto: true }; select.dataset.confirmed = '1'; }
      else if (saved.auto) { const { verdict, auto: a, ...rest } = saved; state.verdicts[id] = rest; delete select.dataset.confirmed; select.value = select.querySelector('option[selected]')?.value ?? 'pending'; }
      applyCriterion(id);
    }
  }
  function paintDecisionText(el, d) {
    if (!el) return;
    el.replaceChildren();
    el.classList.toggle('decidido', !!d);
    if (d) {
      const tick = document.createElement('span');
      tick.className = 'tick'; tick.setAttribute('aria-hidden', 'true'); tick.textContent = '✓';
      el.append(tick, document.createTextNode(` ${data.text.decided.replace('{decision}', data.text.decisions[d])}`));
    } else el.textContent = data.text.undecided;
  }
  function paintDecision(id) {
    const d = decisionOf(id);
    for (const radio of $$(`input[data-decision="${id}"]`)) radio.checked = radio.value === d;
    paintDecisionText($(`[data-decision-text="${id}"]`), d);
    // The title checkbox of the check shows that it has been reviewed: it is ticked when a decision is taken.
    const box = $(`input[data-check="${id}"]`);
    if (box && d) { box.checked = d !== 'pending'; state.checks[id] = box.checked; }
    const article = $(`.comprobacion[data-check-id="${id}"]`);
    if (article) article.dataset.decided = d ? 'true' : 'false';
  }
  function setDecision(id, decision) {
    if (decision) state.decisions[id] = { decision, at: new Date().toISOString() }; else delete state.decisions[id];
    paintDecision(id); save();
    syncCriteria(byId[id]?.wcag ?? []);
    updateCounts();
    if (typeof reviewRefresh === 'function') reviewRefresh();
  }
  for (const c of checks) paintDecision(c.id);
  const syncBox = $('#pasar-matriz');
  if (syncBox) {
    syncBox.checked = state.sync;
    syncBox.addEventListener('change', () => { state.sync = syncBox.checked; save(); syncCriteria([...new Set(checks.flatMap((c) => c.wcag))]); updateCounts(); });
  }
  syncCriteria([...new Set(checks.flatMap((c) => c.wcag))]);
  // "Change" opens the panel with the four decisions; the button says whether it is open.
  function wireChange(root) {
    const button = $('button[data-change]', root);
    const panel = $('.cambiar-panel', root);
    if (!button || !panel) return;
    button.addEventListener('click', () => { panel.hidden = !panel.hidden; button.setAttribute('aria-expanded', String(!panel.hidden)); button.lastElementChild.textContent = panel.hidden ? '+' : '−'; if (!panel.hidden) $('input', panel).focus(); });
  }
  for (const block of $$('.propuesta')) wireChange(block);
  for (const radio of $$('input[data-decision]')) radio.addEventListener('change', () => setDecision(radio.dataset.decision, radio.value));
  for (const button of $$('button[data-confirm]')) {
    button.addEventListener('click', () => setDecision(button.dataset.confirm, confirmOf[byId[button.dataset.confirm].proposal]));
  }
  save();
  updateCounts();

  // ---- Review mode: one check at a time, the evidence on the left and the decision on the right.
  const dialog = $('#revision');
  let current = 0;
  let reviewRefresh = null;
  if (dialog && typeof dialog.showModal === 'function' && checks.length) {
    const el = (id) => $(`#${id}`, dialog);
    const DECISION_KEYS = ['fail', 'pass', 'na', 'pending'];
    const decidedCount = () => checks.filter((c) => { const d = decisionOf(c.id); return d && d !== 'pending'; }).length;
    function show(index) {
      current = Math.max(0, Math.min(checks.length - 1, index));
      const c = checks[current];
      const article = document.getElementById(c.anchor);
      el('rev-sesion').textContent = c.sessionName;
      el('rev-contador').textContent = data.text.review_progress.replace('{n}', current + 1).replace('{total}', checks.length);
      el('rev-decision-t').textContent = c.name;
      // The evidence: what the tool found, plus what to do and the steps. Copies of the content of the check in the list.
      const evidence = el('rev-prueba');
      evidence.replaceChildren();
      for (const part of [$('.lectura', article), $('.evidencia', article), $('details.checklist', article)]) {
        if (part) { const copy = part.cloneNode(true); copy.removeAttribute('style'); copy.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id')); evidence.append(copy); }
      }
      const detail = $('details.checklist', evidence);
      if (detail) detail.open = true;
      const box = el('rev-decision');
      box.replaceChildren();
      const block = $('.propuesta', article).cloneNode(true);
      block.removeAttribute('style');
      // No shared name here: each option is its own Tab stop (a native radio group would be a single stop with arrow keys).
      block.querySelectorAll('input[type=radio]').forEach((n) => n.removeAttribute('name'));
      block.querySelectorAll('[id]').forEach((n) => { n.id = `rev-${n.id}`; });
      block.querySelectorAll('[aria-controls]').forEach((n) => n.setAttribute('aria-controls', `rev-${n.getAttribute('aria-controls')}`));
      const confirm = $('button[data-confirm]', block);
      if (confirm) confirm.addEventListener('click', () => { setDecision(c.id, confirmOf[c.proposal]); advance(); });
      for (const radio of $$('input[data-decision]', block)) {
        radio.addEventListener('change', () => setDecision(c.id, radio.value));
        const n = DECISION_KEYS.indexOf(radio.value) + 1;
        radio.setAttribute('aria-keyshortcuts', String(n));
        const hint = document.createElement('kbd'); hint.setAttribute('aria-hidden', 'true'); hint.textContent = n; radio.parentElement.append(' ', hint);
      }
      wireChange(block);
      const panel = $('.cambiar-panel', block);
      if (panel) { panel.hidden = false; $('button[data-change]', block)?.setAttribute('aria-expanded', 'true'); }
      const d = decisionOf(c.id);
      for (const radio of $$('input[data-decision]', block)) radio.checked = radio.value === d;
      paintDecisionText($('[data-decision-text]', block), d);
      box.append(block);
      const nav = document.createElement('div');
      nav.className = 'decision-fila';
      for (const [label, fn] of [[data.text.review_prev, () => show(current - 1)], [data.text.review_skip, () => show(current + 1)]]) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'secundario'; b.textContent = label; b.addEventListener('click', fn); nav.append(b);
      }
      box.append(nav);
      refreshProgress();
      $('.rev-prueba', dialog).scrollTop = 0;
      // Keep the keyboard where the decision is: the heading of the check, so the next key press (1-4, C, S) works and it is announced.
      const heading = el('rev-decision-t'); heading.tabIndex = -1; heading.focus({ preventScroll: true });
    }
    function refreshProgress() {
      const done = decidedCount();
      // The bar shows where you are in the list (it moves with Next and Previous); the text beside it counts what is decided.
      el('rev-barra').max = checks.length; el('rev-barra').value = current + 1;
      el('rev-hechas').textContent = data.text.review_done.replace('{done}', done).replace('{total}', checks.length);
    }
    function advance() {
      const next = checks.findIndex((c, i) => i > current && !decisionOf(c.id));
      if (next >= 0) show(next); else if (current < checks.length - 1) show(current + 1); else refreshProgress();
    }
    reviewRefresh = () => { if (dialog.open) refreshProgress(); };
    $('#iniciar-revision')?.addEventListener('click', () => {
      const first = checks.findIndex((c) => !decisionOf(c.id));
      dialog.showModal();
      show(first >= 0 ? first : 0);
    });
    el('rev-salir').addEventListener('click', () => dialog.close());
    dialog.addEventListener('keydown', (event) => {
      // Keep the focus inside the dialog while it is open: Tab from the last control goes to the first, Shift+Tab the other way. Esc closes it (native).
      if (event.key === 'Tab') {
        const stops = $$('a[href], button, input, select, textarea, summary, [tabindex]', dialog).filter((n) => n.tabIndex >= 0 && !n.disabled && !n.closest('[hidden]') && n.getClientRects().length);
        if (!stops.length) return;
        const at = stops.indexOf(document.activeElement);
        const last = stops.length - 1;
        if (event.shiftKey && at <= 0) { event.preventDefault(); stops[last].focus(); }
        else if (!event.shiftKey && at === last) { event.preventDefault(); stops[0].focus(); }
        return;
      }
      // Radios and buttons keep their own keys; only text fields and selects swallow the shortcuts.
      if (event.altKey || event.ctrlKey || event.metaKey || event.target.closest?.('input:not([type=radio]):not([type=checkbox]), textarea, select')) return;
      const key = event.key.toLowerCase();
      const c = checks[current];
      const onRadio = !!event.target.matches?.('input[type=radio]');
      if (key === 'c' && c && $('button[data-confirm]', el('rev-decision'))) { event.preventDefault(); $('button[data-confirm]', el('rev-decision')).click(); }
      else if (c && ['1', '2', '3', '4'].includes(key)) { event.preventDefault(); setDecision(c.id, DECISION_KEYS[Number(key) - 1]); advance(); }
      else if (key === 'enter' && onRadio && c) { event.preventDefault(); setDecision(c.id, event.target.value); advance(); }
      else if (key === 'v') { event.preventDefault(); const panel = $('.cambiar-panel', el('rev-decision')); if (panel) panel.hidden = false; $('input[data-decision]', el('rev-decision'))?.focus(); }
      else if (key === 's' || key === 'j' || (key === 'arrowright' && !onRadio)) { event.preventDefault(); show(current + 1); }
      else if (key === 'k' || (key === 'arrowleft' && !onRadio)) { event.preventDefault(); show(current - 1); }
    });
  } else {
    $('#iniciar-revision')?.setAttribute('hidden', '');
  }

  // ---- Findings by severity: a tab selector (arrows, Home and End move between tabs); the panel that is not selected is hidden.
  const tabsRoot = $('[data-tabs]');
  const tabs = tabsRoot ? $$('[role=tab]', tabsRoot) : [];
  function selectTab(tab, focus = false) {
    for (const other of tabs) {
      const on = other === tab;
      other.setAttribute('aria-selected', String(on));
      other.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(other.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    }
    if (focus) tab.focus();
  }
  if (tabs.length) {
    $('[role=tablist]', tabsRoot).hidden = false;
    for (const h of $$('.grupo', tabsRoot)) h.classList.add('sr-only');
    selectTab(tabs[0]);
    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => selectTab(tab));
      tab.addEventListener('keydown', (event) => {
        const to = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
        if (to === undefined) return;
        event.preventDefault();
        selectTab(tabs[to], true);
      });
    });
  }
  // A link to a finding inside a hidden panel opens that panel first.
  function revealPanel(target) {
    const panel = target?.closest?.('[role=tabpanel]');
    if (panel?.hidden) { const tab = tabs.find((t) => t.getAttribute('aria-controls') === panel.id); if (tab) selectTab(tab); }
  }
  if (location.hash.length > 1) { try { revealPanel(document.getElementById(decodeURIComponent(location.hash.slice(1)))); } catch { /* ignore */ } }
  window.addEventListener('hashchange', () => { try { revealPanel(document.getElementById(decodeURIComponent(location.hash.slice(1)))); } catch { /* ignore */ } });

  // Internal links work even where the hash does not navigate (a file shown as data: or in a frame): scroll to the target ourselves.
  document.addEventListener('click', (event) => {
    const a = event.target.closest?.('a[href^="#"]');
    if (!a || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const id = decodeURIComponent(a.getAttribute('href').slice(1));
    const target = id ? document.getElementById(id) : document.body;
    if (!target) return;
    event.preventDefault();
    revealPanel(target);
    const sticky = $('nav.secciones');
    const offset = sticky && getComputedStyle(sticky).position === 'sticky' ? sticky.offsetHeight + 8 : 0;
    window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - offset, behavior: 'auto' });
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    try { history.replaceState(null, '', `#${id}`); } catch { /* data: or sandboxed frame */ }
  });

  const only = $('#solo-indicios');
  function filterChecks() {
    const items = $$('.comprobacion');
    let shown = 0;
    for (const item of items) {
      const hide = only.checked && item.dataset.signs !== 'true';
      item.hidden = hide;
      if (!hide) shown++;
    }
    // The folded block of checks without signs and the group headings with nothing left under them go away too.
    for (const fold of $$('#sin-indicios')) fold.hidden = only.checked;
    for (const h of $$('h3.grupo-manual')) {
      let next = h.nextElementSibling;
      let any = false;
      while (next && !next.matches('h3.grupo-manual')) { if (next.matches('.comprobacion') && !next.hidden) any = true; next = next.nextElementSibling; }
      h.hidden = !any;
    }
    $('#cuenta-filtro').textContent = data.text.showing.replace('{shown}', shown).replace('{total}', items.length);
  }
  if (only) { only.addEventListener('change', filterChecks); filterChecks(); }

  const final = $('#version-final');
  if (final) {
    final.addEventListener('change', () => {
      document.body.classList.toggle('final', final.checked);
      for (const box of $$('input[data-check]')) box.disabled = final.checked;
    });
  }

  $('#exportar')?.addEventListener('click', () => {
    const out = { tool: 'less-human-more-human', url: data.url, scannedAt: data.scannedAt, exportedAt: new Date().toISOString(), verdicts: state.verdicts, decisions: state.decisions, sync: state.sync, checks: state.checks, env: state.env };
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'lhmh-verdicts.json' });
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(link.href);
    say(data.text.exported);
  });

  // Client summary: the template that came with the report, filled in with the verdicts as they are now, downloaded as summary.html.
  $('#exportar-resumen')?.addEventListener('click', () => {
    const template = $('#summary-template').textContent.replace(/<\\\//g, '</');
    const doc = new DOMParser().parseFromString(template, 'text/html');
    const counts = countVerdicts();
    for (const el of doc.querySelectorAll('[data-count]')) el.textContent = counts[el.dataset.count];
    for (const el of doc.querySelectorAll('[data-incomplete]')) el.hidden = counts.pending === 0;
    for (const el of doc.querySelectorAll('[data-complete]')) el.hidden = counts.pending > 0;
    const when = new Date().toLocaleDateString(document.documentElement.lang === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'long' });
    for (const el of doc.querySelectorAll('[data-exported]')) el.textContent = when;
    if (!data.auditor) doc.querySelector('.firma-auditor')?.remove();
    const style = doc.querySelector('style');
    style.textContent = style.textContent.replace('/*BASE_CSS*/', $('style').textContent);
    const blob = new Blob([`<!doctype html>\n${doc.documentElement.outerHTML}\n`], { type: 'text/html' });
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'summary.html' });
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(link.href);
    say(data.text.summary_exported);
  });

  $('#importar')?.addEventListener('change', async (event) => {
    try {
      const parsed = JSON.parse(await event.target.files[0].text());
      if (!parsed || parsed.tool !== 'less-human-more-human' || typeof parsed.verdicts !== 'object') throw new Error('format');
      let count = 0;
      for (const [id, entry] of Object.entries(parsed.verdicts)) {
        if (!$(`select[data-criterion="${id}"]`)) continue;
        const verdict = data.verdicts[entry?.verdict] ? entry.verdict : undefined;
        state.verdicts[id] = { ...(verdict && { verdict }), ...(typeof entry?.note === 'string' && { note: entry.note }) };
        count++;
      }
      Object.assign(state.checks, parsed.checks ?? {});
      if (parsed.decisions && typeof parsed.decisions === 'object') for (const [id, entry] of Object.entries(parsed.decisions)) if (byId[id] && ['fail', 'pass', 'na', 'pending'].includes(entry?.decision)) state.decisions[id] = { decision: entry.decision, at: entry.at };
      Object.assign(state.env, parsed.env ?? {});
      save();
      for (const select of $$('select[data-criterion]')) { if (state.verdicts[select.dataset.criterion]?.verdict) select.dataset.confirmed = '1'; applyCriterion(select.dataset.criterion); }
      for (const c of checks) paintDecision(c.id);
      syncCriteria([...new Set(checks.flatMap((c) => c.wcag))]);
      for (const box of $$('input[data-check]')) box.checked = !!state.checks[box.dataset.check];
      for (const input of $$('input[data-env]')) input.value = state.env[input.dataset.env] ?? '';
      updateCounts();
      say(data.text.imported.replace('{count}', count));
    } catch {
      say(data.text.import_failed);
    }
    event.target.value = '';
  });
})();
