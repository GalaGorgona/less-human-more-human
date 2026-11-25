// What a page shows of its navigation and its help, to compare pages with each other (criteria 3.2.3, 3.2.4, 3.2.6, 2.4.5).
// probeConsistency runs inside the page; the comparison is in src/assist/consistency.js.

export function probeConsistency() {
  const text = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const region = (el) => {
    if (el.closest('footer, [role=contentinfo]')) return 'footer';
    if (el.closest('header, [role=banner]')) return 'header';
    for (let e = el; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') return 'floating';
    return 'main';
  };
  const mainNav = document.querySelector('header nav, [role=banner] nav, nav') ?? document.querySelector('header');
  const nav = mainNav ? [...mainNav.querySelectorAll('a[href]')].filter(visible).map(text).filter(Boolean).slice(0, 40) : [];
  const links = [...document.querySelectorAll('header a[href], nav a[href], footer a[href]')].filter(visible)
    .map((a) => ({ href: a.getAttribute('href').replace(/#.*$/, '').replace(/\/$/, ''), text: text(a) }))
    .filter((l) => l.href && !/^(javascript|mailto|tel):/i.test(l.href) && l.text).slice(0, 120);
  const kinds = [
    ['contact', /contact|escr[íi]b|write to us|get in touch|ayuda|help|soporte|support/i],
    ['chat', /chat|whatsapp|messenger|asistente|assistant/i],
    ['faq', /faq|preguntas frecuentes|frequently asked/i],
  ];
  const help = [];
  for (const el of document.querySelectorAll('a[href], button, [role=button]')) {
    if (!visible(el)) continue;
    const label = text(el);
    const hay = `${label} ${el.getAttribute('href') ?? ''} ${el.id} ${typeof el.className === 'string' ? el.className : ''}`;
    for (const [kind, re] of kinds) {
      if (re.test(hay) && !help.some((h) => h.kind === kind && h.where === region(el))) help.push({ kind, where: region(el), text: label });
    }
  }
  const search = !!document.querySelector('[role=search], input[type=search], input[name=s], input[name=q], input[name=search], form[action*=search]');
  const sitemap = [...document.querySelectorAll('a[href]')].some((a) => /sitemap|mapa[- ]?(del|de)[- ]?sitio|mapa[- ]?web|site[- ]?map/i.test(`${a.getAttribute('href')} ${text(a)}`));
  return { nav, links, help, search, sitemap };
}
