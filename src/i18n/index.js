import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const load = (name) => JSON.parse(readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8'));

export const LANGS = ['en', 'es'];
const DICTIONARIES = { en: load('en'), es: load('es') };

// Spanish if the system is in Spanish, English otherwise (CLAUDE.md, section 14).
export function detectLang(env = process.env) {
  const raw = env.LC_ALL || env.LC_MESSAGES || env.LANG || Intl.DateTimeFormat().resolvedOptions().locale || '';
  return /^es/i.test(raw) ? 'es' : 'en';
}

function fill(text, vars) {
  return text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
}

// Returns a translator for one language. A missing key returns the key itself.
export function createT(lang) {
  const dict = DICTIONARIES[lang];
  const t = (key, vars = {}) => fill(dict[key] ?? key, vars);
  t.has = (key) => key in dict;
  // Picks key_one or key_other and always passes `count` to the text.
  t.plural = (key, count, vars = {}) => t(`${key}_${count === 1 ? 'one' : 'other'}`, { count, ...vars });
  t.lang = lang;
  return t;
}

export function dictionary(lang) {
  return DICTIONARIES[lang];
}

// Rule help text in the report language, from axe-core's own translation when it has one.
export function axeHelp(rule, lang) {
  if (lang === 'es') {
    const translated = require('axe-core/locales/es.json').rules?.[rule.id]?.help;
    // axe's Spanish text says "zum"; we write "zoom" (user's decision, see test/i18n.test.js).
    if (translated) return translated.replace(/\bzum\b/gi, (w) => (w[0] === 'Z' ? 'Zoom' : 'zoom'));
  }
  return rule.help;
}
