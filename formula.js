// formula.js — small, safe math expression compiler.
// compile(src) -> { fn(x, y), error }
// Supports: + - * / % ^ ** , unary - + , parentheses
// Variables: x, y
// Constants: pi, e, tau, phi, inf
// Functions: sin cos tan asin acos atan atan2 sinh cosh tanh asinh acosh atanh
//            sqrt cbrt exp log ln log10 log2 abs sign floor ceil round trunc
//            pow min max hypot mod gcd
// Notes:
//  - "^" is mapped to Math.pow (right-associative), matching common math notation.
//  - implicit multiplication is NOT supported (write 2*x, not 2x).
//  - identifiers are case-insensitive.

const CONSTS = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
  phi: (1 + Math.sqrt(5)) / 2,
  inf: Infinity,
};

const FUNCS = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
  sqrt: Math.sqrt, cbrt: Math.cbrt,
  exp: Math.exp, log: Math.log, ln: Math.log,
  log10: Math.log10, log2: Math.log2,
  abs: Math.abs, sign: Math.sign,
  floor: Math.floor, ceil: Math.ceil, round: Math.round, trunc: Math.trunc,
  pow: Math.pow, min: Math.min, max: Math.max, hypot: Math.hypot,
  mod: (a, b) => ((a % b) + b) % b,
};

// ---- Tokenizer ----
function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n') { i++; continue; }

    // number (incl. .5, 5., 5e-3, 1.2e10)
    if ((c >= '0' && c <= '9') || (c === '.' && src[i + 1] >= '0' && src[i + 1] <= '9')) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      if (src[j] === 'e' || src[j] === 'E') {
        j++;
        if (src[j] === '+' || src[j] === '-') j++;
        while (j < src.length && /[0-9]/.test(src[j])) j++;
      }
      const num = parseFloat(src.slice(i, j));
      if (Number.isNaN(num)) throw new Error(`bad number near col ${i + 1}`);
      tokens.push({ t: 'num', v: num });
      i = j;
      continue;
    }

    // identifier
    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_') {
      let j = i;
      while (j < src.length && /[a-zA-Z0-9_]/.test(src[j])) j++;
      tokens.push({ t: 'id', v: src.slice(i, j).toLowerCase() });
      i = j;
      continue;
    }

    // operators / punctuation
    if (src.slice(i, i + 2) === '**') { tokens.push({ t: 'op', v: '^' }); i += 2; continue; }
    if ('+-*/%^(),'.includes(c))      { tokens.push({ t: 'op', v: c }); i++; continue; }

    throw new Error(`unexpected character "${c}" at col ${i + 1}`);
  }
  tokens.push({ t: 'eof' });
  return tokens;
}

// ---- Parser (recursive descent, builds an AST of closures) ----
// Grammar:
//   expr   := term (('+'|'-') term)*
//   term   := unary (('*'|'/'|'%') unary)*
//   unary  := ('+'|'-') unary | power
//   power  := atom ('^' unary)?         (right-associative)
//   atom   := num | id ['(' args ')'] | '(' expr ')'

function parse(tokens) {
  let p = 0;
  const peek = () => tokens[p];
  const eat = (t, v) => {
    const tk = tokens[p];
    if (tk.t === t && (v === undefined || tk.v === v)) { p++; return tk; }
    return null;
  };
  const expect = (t, v) => {
    const tk = eat(t, v);
    if (!tk) throw new Error(`expected ${v ?? t}, got "${tokens[p].v ?? tokens[p].t}"`);
    return tk;
  };

  function parseExpr() {
    let left = parseTerm();
    while (true) {
      const op = (peek().t === 'op' && (peek().v === '+' || peek().v === '-')) ? eat('op') : null;
      if (!op) break;
      const right = parseTerm();
      const a = left, b = right, sym = op.v;
      left = sym === '+' ? (x, y) => a(x, y) + b(x, y) : (x, y) => a(x, y) - b(x, y);
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    while (true) {
      const op = (peek().t === 'op' && '*/%'.includes(peek().v)) ? eat('op') : null;
      if (!op) break;
      const right = parseUnary();
      const a = left, b = right;
      if (op.v === '*') left = (x, y) => a(x, y) * b(x, y);
      else if (op.v === '/') left = (x, y) => a(x, y) / b(x, y);
      else left = (x, y) => ((a(x, y) % b(x, y)) + b(x, y)) % b(x, y);
    }
    return left;
  }

  function parseUnary() {
    if (peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
      const op = eat('op').v;
      const u = parseUnary();
      return op === '-' ? (x, y) => -u(x, y) : u;
    }
    return parsePower();
  }

  function parsePower() {
    const base = parseAtom();
    if (peek().t === 'op' && peek().v === '^') {
      eat('op', '^');
      const exp = parseUnary(); // right-assoc
      return (x, y) => Math.pow(base(x, y), exp(x, y));
    }
    return base;
  }

  function parseAtom() {
    const tk = peek();
    if (tk.t === 'num') { p++; const v = tk.v; return () => v; }
    if (tk.t === 'op' && tk.v === '(') {
      eat('op', '(');
      const e = parseExpr();
      expect('op', ')');
      return e;
    }
    if (tk.t === 'id') {
      p++;
      const name = tk.v;
      // function call?
      if (peek().t === 'op' && peek().v === '(') {
        eat('op', '(');
        const args = [];
        if (!(peek().t === 'op' && peek().v === ')')) {
          args.push(parseExpr());
          while (eat('op', ',')) args.push(parseExpr());
        }
        expect('op', ')');
        const fn = FUNCS[name];
        if (!fn) throw new Error(`unknown function "${name}"`);
        if (args.length === 1) { const a = args[0]; return (x, y) => fn(a(x, y)); }
        if (args.length === 2) { const a = args[0], b = args[1]; return (x, y) => fn(a(x, y), b(x, y)); }
        return (x, y) => fn(...args.map((a) => a(x, y)));
      }
      // variable / constant
      if (name === 'x') return (x) => x;
      if (name === 'y') return (_x, y) => y;
      if (name in CONSTS) { const v = CONSTS[name]; return () => v; }
      throw new Error(`unknown identifier "${name}"`);
    }
    throw new Error(`unexpected token "${tk.v ?? tk.t}"`);
  }

  const node = parseExpr();
  if (peek().t !== 'eof') throw new Error(`unexpected trailing token "${peek().v}"`);
  return node;
}

export function compile(src) {
  try {
    const trimmed = (src || '').trim();
    if (!trimmed) return { fn: null, error: 'empty' };
    // Strip leading "z =" or "f(x,y) =" if user wrote it
    const cleaned = trimmed
      .replace(/^z\s*=\s*/i, '')
      .replace(/^f\s*\(\s*x\s*,\s*y\s*\)\s*=\s*/i, '');
    const tokens = tokenize(cleaned);
    const fn = parse(tokens);
    // sanity-test the compiled fn
    const t = fn(0.5, 0.5);
    if (typeof t !== 'number') throw new Error('formula did not produce a number');
    return { fn, error: null };
  } catch (e) {
    return { fn: null, error: e.message };
  }
}
