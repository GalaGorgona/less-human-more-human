// Client script of report.html: saves the person's work in this browser, exports and imports it, and updates the counts.
// Everything that touches localStorage is wrapped in try/catch: the report must work without it.
(() => {
  const data = JSON.parse(document.getElementById('lhmh-data').textContent);
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const KEY = `lhmh:${data.url}`;
  let state = { verdicts: {}, checks: {}, env: {} };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && typeof saved === 'object') state = { verdicts: saved.verdicts ?? {}, checks: saved.checks ?? {}, env: saved.env ?? {} };
  } catch { /* no storage: the report still works */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ } };

  const chip = (v) => `<span class="v v-${v}"><b aria-hidden="true">${data.verdicts[v].symbol}</b> <span class="v-t">${data.verdicts[v].html}</span></span>`;
  const say = (msg) => { const el = $('#io-status'); if (el) el.textContent = msg; };

  function updateCounts() {
    const counts = { fail: 0, possible: 0, pending: 0, na: 0, pass: 0 };
    // A "not applicable" nobody has touched is still waiting for a person: it counts as to review.
    for (const select of $$('select[data-criterion]')) {
      const untouched = select.value === 'na' && select.querySelector('option[selected]')?.value === 'na' && !select.dataset.confirmed;
      counts[untouched ? 'pending' : select.value]++;
    }
    for (const el of $$('[data-count]')) el.textContent = counts[el.dataset.count];
    const incomplete = counts.pending > 0;
    for (const el of $$('[data-incomplete]')) el.hidden = !incomplete;
    for (const el of $$('[data-complete]')) el.hidden = incomplete;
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
  }

  for (const select of $$('select[data-criterion]')) {
    applyCriterion(select.dataset.criterion);
    select.addEventListener('change', () => {
      const id = select.dataset.criterion;
      state.verdicts[id] = { ...state.verdicts[id], verdict: select.value };
      save(); applyCriterion(id); updateCounts();
    });
  }
  for (const note of $$('input[data-note]')) {
    note.addEventListener('input', () => {
      const id = note.dataset.note;
      state.verdicts[id] = { ...state.verdicts[id], note: note.value };
      save();
      const readonly = $(`[data-note-text="${id}"]`);
      if (readonly) readonly.textContent = note.value;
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
  updateCounts();

  // Internal links work even where the hash does not navigate (a file shown as data: or in a frame): scroll to the target ourselves.
  document.addEventListener('click', (event) => {
    const a = event.target.closest?.('a[href^="#"]');
    if (!a || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const id = decodeURIComponent(a.getAttribute('href').slice(1));
    const target = id ? document.getElementById(id) : document.body;
    if (!target) return;
    event.preventDefault();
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
    const out = { tool: 'less-human-more-human', url: data.url, scannedAt: data.scannedAt, exportedAt: new Date().toISOString(), verdicts: state.verdicts, checks: state.checks, env: state.env };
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
    const counts = { fail: 0, possible: 0, pending: 0, na: 0, pass: 0 };
    for (const select of $$('select[data-criterion]')) counts[select.value]++;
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
      Object.assign(state.env, parsed.env ?? {});
      save();
      for (const select of $$('select[data-criterion]')) applyCriterion(select.dataset.criterion);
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
