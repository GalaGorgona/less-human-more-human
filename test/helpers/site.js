import http from 'node:http';

// Tiny local website for tests. routes: { '/path': string | { status, type, body, headers } | (req, base) => same }.
export async function startSite(routes) {
  let base = '';
  const server = http.createServer((req, res) => {
    const path = req.url.split('?')[0];
    let route = routes[path];
    if (typeof route === 'function') route = route(req, base);
    if (route === undefined) { res.statusCode = 404; res.setHeader('content-type', 'text/html'); return res.end('<!doctype html><title>404</title><p>Not found'); }
    if (typeof route === 'string') route = { body: route };
    res.statusCode = route.status ?? 200;
    res.setHeader('content-type', route.type ?? 'text/html');
    for (const [k, v] of Object.entries(route.headers ?? {})) res.setHeader(k, v);
    res.end(route.body ?? '');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  return { base, close: () => new Promise((r) => server.close(r)) };
}

export const page = (title, body = '') =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title><meta name="viewport" content="width=device-width, initial-scale=1"><body><main><h1>${title}</h1>${body}</main></body></html>`;

export const urlset = (urls, { hreflang = false } = {}) =>
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">` +
  urls.map((u) => {
    const loc = typeof u === 'string' ? u : u.loc;
    const alts = typeof u === 'string' ? [] : u.alternates ?? [];
    return `<url><loc>${loc}</loc>${alts.map((a) => `<xhtml:link rel="alternate" hreflang="${a.lang}" href="${a.href}"/>`).join('')}</url>`;
  }).join('') + `</urlset>`;

export const sitemapIndex = (urls) =>
  `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">` +
  urls.map((u) => `<sitemap><loc>${u}</loc></sitemap>`).join('') + `</sitemapindex>`;
