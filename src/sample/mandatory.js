// Mandatory pages (CLAUDE.md, section 5.1, point 4), found by URL or link text.
// Patterns, not user-facing text: Spanish, English, Catalan and Italian (plus a few French/German).
export const MANDATORY_KINDS = ['contact', 'legal', 'accessibility', 'search'];

const TOKENS = {
  contact: ['contact', 'contacto', 'contacte', 'contatti', 'contattaci', 'contactez', 'kontakt'],
  legal: ['legal', 'avisolegal', 'legali', 'legale', 'privacy', 'privacidad', 'privacitat', 'cookies', 'cookie', 'terms', 'imprint', 'impressum'],
  accessibility: ['accessibility', 'accesibilidad', 'accessibilitat', 'accessibilita', 'accessibilite', 'barrierefreiheit'],
  search: ['search', 'buscar', 'buscador', 'busqueda', 'cerca', 'cercador', 'ricerca', 'recherche', 'suche'],
};

const tokens = (text) =>
  text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(Boolean);

// Which mandatory kind (if any) a URL path or a link text looks like.
export function mandatoryKind(text) {
  const words = new Set(tokens(text));
  return MANDATORY_KINDS.find((kind) => TOKENS[kind].some((t) => words.has(t))) ?? null;
}
