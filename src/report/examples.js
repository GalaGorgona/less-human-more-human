// Code examples for the rules we explain (CLAUDE.md, 10.1). Code is the same in every language; "…" marks what the person writes.
export const EXAMPLES = {
  'image-alt': { before: '<img src="chart.png">', after: '<img src="chart.png" alt="…">\n<img src="divider.png" alt="">  <!-- decorative image -->' },
  'link-name': { before: '<a href="/next">\n  <i class="icon-arrow"></i>\n</a>', after: '<a href="/next" aria-label="…">\n  <i class="icon-arrow" aria-hidden="true"></i>\n</a>' },
  'button-name': { before: '<button>\n  <svg>…</svg>\n</button>', after: '<button aria-label="…">\n  <svg aria-hidden="true">…</svg>\n</button>' },
  'html-has-lang': { before: '<html>', after: '<html lang="es">' },
  'select-name': { before: '<select id="country">…</select>', after: '<label for="country">…</label>\n<select id="country">…</select>' },
  'label': { before: '<input type="text" id="name">', after: '<label for="name">…</label>\n<input type="text" id="name">' },
  'color-contrast': { before: 'p { color: #999; background: #fff; }', after: 'p { color: #595959; background: #fff; } /* 7:1 */' },
  'target-size': { before: 'a.icon { width: 16px; height: 16px; }', after: 'a.icon { min-width: 24px; min-height: 24px; }' },
  'meta-viewport': { before: '<meta name="viewport" content="width=device-width, user-scalable=no">', after: '<meta name="viewport" content="width=device-width, initial-scale=1">' },
  'document-title': { before: '<title></title>', after: '<title>… | Site name</title>' },
  'lhmh-skip-link-broken': { before: '<a href="#content">Skip</a>  <!-- no #content -->', after: '<a href="#content">Skip</a>\n<main id="content" tabindex="-1">…</main>' },
  'lhmh-focus-invisible': { before: 'a:focus { outline: none; }', after: 'a:focus-visible {\n  outline: 2px solid currentColor;\n  outline-offset: 2px;\n}' },
  'lhmh-focus-offscreen': { before: '.panel { position: absolute; left: 100%; }', after: '.panel { visibility: hidden; }  /* or the inert attribute */' },
  'lhmh-menu-outside-nav': { before: '<ul class="menu">…</ul>', after: '<nav aria-label="…">\n  <ul class="menu">…</ul>\n</nav>' },
};
