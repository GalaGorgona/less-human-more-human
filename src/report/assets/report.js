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

  const chip = (v) => `<span class="v v-${v}"><b aria-hidden="true">${data.verdicts[v].symbol}</b> ${data.verdicts[v].label}</span>`;
  const say = (msg) => { const el = $('#io-status'); if (el) el.textContent = msg; };

  function updateCounts() {
    const counts = { fail: 0, possible: 0, pending: 0, na: 0, pass: 0 };
    for (const select of $$('select[data-criterion]')) counts[select.value]++;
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

  const only = $('#solo-indicios');
  function filterChecks() {
    const items = $$('.comprobacion');
    let shown = 0;
    for (const item of items) {
      const hide = only.checked && item.dataset.signs !== 'true';
      item.hidden = hide;
      if (!hide) shown++;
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
