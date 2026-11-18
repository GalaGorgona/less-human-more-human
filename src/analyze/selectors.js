// Turns an axe selector into a component key: the same component on different pages gives the same key.
// Removes positions (:nth-child), generated IDs and hashed class names (CLAUDE.md, section 6.3).

const GENERATED_ID = /\d{2,}|^[a-f0-9]{8,}$|^(ember|react|radix|headlessui|mui)[-_:]|^:r|[-_][a-z0-9]{6,}$/i;
const GENERATED_CLASS = /^(css|sc|jsx|emotion|styled|svelte|astro)-|\d{3,}|__[A-Za-z0-9_-]{5,}$|-[a-f0-9]{6,}$/i;
const POSITIONAL = /:(nth-child|nth-of-type|nth-last-child|nth-last-of-type)\([^)]*\)/g;

// Splits on combinators that are not inside brackets, parentheses or quotes.
function splitCompounds(selector) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let current = '';
  const flush = () => { if (current) parts.push({ compound: current }); current = ''; };
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (quote) { current += c; if (c === quote && selector[i - 1] !== '\\') quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; current += c; continue; }
    if (c === '[' || c === '(') depth++;
    if (c === ']' || c === ')') depth--;
    if (depth === 0 && (c === '>' || c === '+' || c === '~')) {
      flush();
      if (parts.length && parts[parts.length - 1].combinator === ' ') parts.pop();
      parts.push({ combinator: c });
      continue;
    }
    if (depth === 0 && c === ' ') {
      flush();
      if (parts.length && !parts[parts.length - 1].combinator) parts.push({ combinator: ' ' });
      continue;
    }
    current += c;
  }
  flush();
  return parts;
}

// Brackets and parentheses are kept as they are (except [id="..."]); ids and classes are checked only outside them.
const GROUPS = /(\[(?:[^\]"']|"[^"]*"|'[^']*')*\]|\([^)]*\))/;

function cleanCompound(compound) {
  const pieces = compound.replace(POSITIONAL, '').split(GROUPS).map((piece) => {
    if (piece.startsWith('[')) {
      const m = /^\[id=("|')(.*?)\1\]$/.exec(piece);
      return m && GENERATED_ID.test(m[2]) ? '' : piece;
    }
    if (piece.startsWith('(')) return piece;
    return piece
      .replace(/#((?:\\.|[^\s>+~.#[:])+)/g, (m, id) => (GENERATED_ID.test(id.replace(/\\/g, '')) || /\\/.test(id) ? '' : m))
      .replace(/\.((?:\\.|[^\s>+~.#[:])+)/g, (m, cls) => (GENERATED_CLASS.test(cls.replace(/\\/g, '')) ? '' : m));
  });
  return pieces.join('') || '*';
}

export function normalizeSelector(selector) {
  return selector
    .split(' >>> ')
    .map((chain) =>
      splitCompounds(chain.trim())
        .map((p) => (p.combinator === ' ' ? ' ' : p.combinator ? ` ${p.combinator} ` : cleanCompound(p.compound)))
        .join('')
        // axe sometimes starts the path at html, head or body and sometimes does not: same element.
        .replace(/^(html|head|body)( > (html|head|body))* > (?=\S)/, ''))
    .join(' >>> ');
}
