// Math lines. Text like "K(x) = A*e^(-λ*(x mod 1)) - 2, x mod 1 < 1/2" becomes a function of x.
// y is pitch in octaves from C3. A condition after the comma says where the line sounds.

export type Node =
  | { t: 'num'; v: number; raw: string }
  | { t: 'note'; v: number; raw: string }
  | { t: 'id'; n: string }
  | { t: 'un'; a: Node }
  | { t: 'bin'; op: string; a: Node; b: Node }
  | { t: 'call'; f: string; args: Node[] }
  | { t: 'list'; items: Node[] }
  | { t: 'idx'; a: Node; i: Node }
  | { t: 'grp'; k: '(' | '⌊' | '⌈'; a: Node };

export interface Parsed { fn?: string; body: Node; cond?: Node; ids: string[] }
export interface Env { num: (name: string) => number; len: () => number }

const SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const NOTE = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const NOTE_RE = /^([A-G])(#|b|♭|♯)?(-?\d+)(?![\w.])/;

/** "Eb2" -> octaves from C3, or null if it is not a note name. */
export function noteToY(s: string): number | null {
  const m = NOTE_RE.exec(s);
  if (!m || m[0].length !== s.length) return null;
  const acc = m[2] === '#' || m[2] === '♯' ? 1 : m[2] ? -1 : 0;
  return +m[3] - 3 + (SEMI[m[1]] + acc) / 12;
}
/** octaves from C3 -> nearest note name, "E♭2". */
export function yToNote(y: number): string {
  const s = Math.round(y * 12);
  return NOTE[((s % 12) + 12) % 12] + (3 + Math.floor(s / 12));
}
export const prettyNote = (s: string) => s.replace(/([A-G])b/g, '$1♭').replace(/([A-G])#/g, '$1♯');

const FUNCS: Record<string, (...a: number[]) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, ln: Math.log, log: Math.log, log2: Math.log2,
  sqrt: Math.sqrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
  min: Math.min, max: Math.max, frac: (a) => a - Math.floor(a),
  clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
  noise: (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }, // the same 'random' number for the same n
};
const CONSTS: Record<string, number> = { pi: Math.PI, π: Math.PI, tau: 2 * Math.PI, τ: 2 * Math.PI, e: Math.E };
const WORDS = new Set(['mod', 'and', 'or']);
const ID_RE = /^[A-Za-z_\u0370-\u03FF][\w\u0370-\u03FF]*/;
const OPS = ['<=', '>=', '==', '!=', '**', '&&', '||', ...'+-−*·×/^%()[]{}⌊⌋⌈⌉,<>=≤≥≠'];

type Tok = { k: 'num' | 'note' | 'id' | 'op' | 'end'; s: string; v?: number };

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const rest = src.slice(i);
    const sp = /^\s+/.exec(rest);
    if (sp) { i += sp[0].length; continue; }
    let m = NOTE_RE.exec(rest);
    if (m) { out.push({ k: 'note', s: m[0], v: noteToY(m[0])! }); i += m[0].length; continue; }
    m = /^(\d+\.?\d*|\.\d+)/.exec(rest);
    if (m) { out.push({ k: 'num', s: m[0], v: +m[0] }); i += m[0].length; continue; }
    m = ID_RE.exec(rest);
    if (m) { out.push({ k: WORDS.has(m[0]) ? 'op' : 'id', s: m[0] }); i += m[0].length; continue; }
    const op = OPS.find((o) => rest.startsWith(o));
    if (!op) throw new Error(`I can't read “${rest[0]}”`);
    out.push({ k: 'op', s: op }); i += op.length;
  }
  out.push({ k: 'end', s: 'the end' });
  return out;
}

export function parse(src: string): Parsed {
  let fn: string | undefined;
  const head = /^\s*([A-Za-z\u0370-\u03FF]\w*)\s*\(\s*x\s*\)\s*=(?!=)/.exec(src);
  if (head) { fn = head[1]; src = src.slice(head[0].length); }
  const toks = lex(src);
  let p = 0;
  const ids = new Set<string>();
  const peek = () => toks[p];
  const is = (...s: string[]) => toks[p].k === 'op' && s.includes(toks[p].s);
  const eat = (s: string) => { if (!is(s)) throw new Error(`expected “${s}” but found ${toks[p].k === 'end' ? 'the end' : '“' + toks[p].s + '”'}`); p++; };
  const bin = (op: string, a: Node, b: Node): Node => ({ t: 'bin', op, a, b });

  const or = (): Node => { let a = and(); while (is('or', '||')) { p++; a = bin('or', a, and()); } return a; };
  const and = (): Node => { let a = cmp(); while (is('and', '&&')) { p++; a = bin('and', a, cmp()); } return a; };
  const CMP: Record<string, string> = { '<': '<', '>': '>', '<=': '≤', '≤': '≤', '>=': '≥', '≥': '≥', '=': '=', '==': '=', '!=': '≠', '≠': '≠' };
  const cmp = (): Node => {
    let a = add(), out: Node | null = null;
    while (toks[p].k === 'op' && CMP[toks[p].s]) {            // a < b < c chains
      const op = CMP[toks[p++].s], b = add(), c = bin(op, a, b);
      out = out ? bin('and', out, c) : c; a = b;
    }
    return out ?? a;
  };
  const add = (): Node => {
    let a = mul();
    while (is('+', '-', '−')) { const op = toks[p++].s === '+' ? '+' : '-'; a = bin(op, a, mul()); }
    return a;
  };
  const startsValue = () => { const t = peek(); return t.k === 'num' || t.k === 'id' || t.k === 'note' || (t.k === 'op' && ['(', '⌊', '⌈', '{'].includes(t.s)); };
  const mul = (): Node => {
    let a = unary();
    for (;;) {
      if (is('*', '·', '×')) { p++; a = bin('*', a, unary()); }
      else if (is('/')) { p++; a = bin('/', a, unary()); }
      else if (is('mod', '%')) { p++; a = bin('mod', a, unary()); }
      else if (startsValue()) a = bin('*', a, pow());       // 2x, 3(x+1)
      else return a;
    }
  };
  const unary = (): Node => {
    if (is('-', '−')) { p++; return { t: 'un', a: unary() }; }
    if (is('+')) { p++; return unary(); }
    return pow();
  };
  const pow = (): Node => {
    const a = postfix();
    if (is('^', '**')) { p++; return bin('^', a, unary()); }
    return a;
  };
  const postfix = (): Node => {
    let a = primary();
    while (is('[')) { p++; const i = or(); eat(']'); a = { t: 'idx', a, i }; }
    return a;
  };
  const list = (close: string): Node => {
    const items: Node[] = [];
    if (!is(close)) do items.push(or()); while (is(',') && ++p);
    eat(close);
    if (!items.length) throw new Error('the list is empty');
    return { t: 'list', items };
  };
  const primary = (): Node => {
    const t = toks[p++];
    if (t.k === 'num') return { t: 'num', v: t.v!, raw: t.s };
    if (t.k === 'note') return { t: 'note', v: t.v!, raw: t.s };
    if (t.k === 'id') {
      if (FUNCS[t.s] && is('(')) {
        p++;
        const args: Node[] = [];
        if (!is(')')) do args.push(or()); while (is(',') && ++p);
        eat(')');
        return { t: 'call', f: t.s, args };
      }
      if (FUNCS[t.s]) throw new Error(`${t.s} needs brackets, like ${t.s}(x)`);
      if (t.s !== 'x' && t.s !== 'len' && !(t.s in CONSTS)) ids.add(t.s);
      return { t: 'id', n: t.s };
    }
    if (t.k === 'op') {
      if (t.s === '(') { const a = or(); eat(')'); return { t: 'grp', k: '(', a }; }
      if (t.s === '⌊') { const a = or(); eat('⌋'); return { t: 'grp', k: '⌊', a }; }
      if (t.s === '⌈') { const a = or(); eat('⌉'); return { t: 'grp', k: '⌈', a }; }
      if (t.s === '{') return list('}');
      if (t.s === '[') return list(']');
    }
    throw new Error(t.k === 'end' ? 'the formula stops early' : `“${t.s}” is in the wrong place`);
  };

  const body = or();
  let cond: Node | undefined;
  if (is(',')) { p++; cond = or(); }
  if (toks[p].k !== 'end') throw new Error(`“${toks[p].s}” is in the wrong place`);
  if (body.t === 'list') throw new Error('pick from the list with an index, like {0, 3, 7}[x]');
  return { fn, body, cond, ids: [...ids] };
}

type F = (x: number) => number;

function comp(n: Node, env: Env): F {
  switch (n.t) {
    case 'num': case 'note': { const v = n.v; return () => v; }
    case 'id': {
      const name = n.n;
      if (name === 'x') return (x) => x;
      if (name === 'len') return () => env.len();
      if (name in CONSTS) { const v = CONSTS[name]; return () => v; }
      return () => env.num(name);
    }
    case 'un': { const a = comp(n.a, env); return (x) => -a(x); }
    case 'grp': {
      const a = comp(n.a, env);
      return n.k === '(' ? a : n.k === '⌊' ? (x) => Math.floor(a(x)) : (x) => Math.ceil(a(x));
    }
    case 'call': {
      const f = FUNCS[n.f], args = n.args.map((a) => comp(a, env));
      if (args.length === 1) { const a = args[0]; return (x) => f(a(x)); }
      return (x) => f(...args.map((a) => a(x)));
    }
    case 'list': throw new Error('pick from the list with an index, like {0, 3, 7}[x]');
    case 'idx': {
      if (n.a.t !== 'list') throw new Error('only a list {a, b, c} can take an index');
      const items = n.a.items.map((a) => comp(a, env)), i = comp(n.i, env), len = items.length;
      return (x) => { const k = Math.floor(i(x) + 1e-9); return items[((k % len) + len) % len](x); };
    }
    case 'bin': {
      const a = comp(n.a, env), b = comp(n.b, env);
      switch (n.op) {
        case '+': return (x) => a(x) + b(x);
        case '-': return (x) => a(x) - b(x);
        case '*': return (x) => a(x) * b(x);
        case '/': return (x) => a(x) / b(x);
        case '^': return (x) => Math.pow(a(x), b(x));
        case 'mod': return (x) => { const d = b(x), v = a(x); return v - d * Math.floor(v / d); };
        case '<': return (x) => +(a(x) < b(x) - 1e-9);
        case '>': return (x) => +(a(x) > b(x) + 1e-9);
        case '≤': return (x) => +(a(x) <= b(x) + 1e-9);
        case '≥': return (x) => +(a(x) >= b(x) - 1e-9);
        case '=': return (x) => +(Math.abs(a(x) - b(x)) < 1e-9);
        case '≠': return (x) => +(Math.abs(a(x) - b(x)) >= 1e-9);
        case 'and': return (x) => +(a(x) !== 0 && b(x) !== 0);
        default: return (x) => +(a(x) !== 0 || b(x) !== 0);
      }
    }
  }
}

/** Returns pitch at x, or null where the line is silent. */
export function compile(p: Parsed, env: Env): (x: number) => number | null {
  const body = comp(p.body, env), cond = p.cond ? comp(p.cond, env) : null;
  return (x) => {
    if (cond && !cond(x)) return null;
    const y = body(x);
    return Number.isFinite(y) ? y : null;
  };
}

const unwrap = (n: Node): Node => (n.t === 'grp' && n.k === '(' ? n.a : n);

/** The formula as typeset HTML: italics, real superscripts, subscripted list picks. */
export function toHTML(n: Node): string {
  switch (n.t) {
    case 'num': return n.raw;
    case 'note': return prettyNote(n.raw);
    case 'id': return n.n === 'x' || n.n in CONSTS || n.n === 'len' ? `<i>${n.n === 'pi' ? 'π' : n.n === 'tau' ? 'τ' : n.n}</i>` : `<b data-k="${n.n}">${n.n}</b>`;
    case 'un': return '−' + toHTML(n.a);
    case 'grp': return n.k === '(' ? `(${toHTML(n.a)})` : n.k === '⌊' ? `⌊${toHTML(n.a)}⌋` : `⌈${toHTML(n.a)}⌉`;
    case 'call': return `${n.f}(${n.args.map(toHTML).join(', ')})`;
    case 'list': return `{${n.items.map(toHTML).join(', ')}}`;
    case 'idx': return `${toHTML(n.a)}<sub>${toHTML(n.i.t === 'grp' && n.i.k === '⌊' ? n.i : { t: 'grp', k: '⌊', a: unwrap(n.i) })}</sub>`;
    case 'bin': {
      const a = toHTML(n.a), b = toHTML(n.b);
      switch (n.op) {
        case '^': return `${a}<sup>${toHTML(unwrap(n.b))}</sup>`;
        case '*': return /^[\d.]+$/.test(a) && !/^[\d.−]/.test(b) ? a + b : `${a}·${b}`;
        case '-': return `${a} − ${b}`;
        case '/': return `${a}/${b}`;
        case 'and': return `${a} and ${b}`;
        case 'or': return `${a} or ${b}`;
        default: return `${a} ${n.op} ${b}`;
      }
    }
  }
}

/** The same formula as a JavaScript expression in x, for the code view. */
export function toJS(n: Node): string {
  switch (n.t) {
    case 'num': return n.raw;
    case 'note': return `note("${n.raw}")`;
    case 'id': return n.n;
    case 'un': return n.a.t === 'bin' ? `-(${toJS(n.a)})` : '-' + toJS(n.a);
    case 'grp': return n.k === '(' ? `(${toJS(n.a)})` : `${n.k === '⌊' ? 'floor' : 'ceil'}(${toJS(n.a)})`;
    case 'call': return `${n.f}(${n.args.map(toJS).join(', ')})`;
    case 'list': return `[${n.items.map(toJS).join(', ')}]`;
    case 'idx': return `pick(${toJS(n.a)}, ${toJS(unwrap(n.i))})`;
    case 'bin': {
      const a = toJS(n.a), b = toJS(n.b);
      const op: Record<string, string> = { '^': '**', mod: '%', '≤': '<=', '≥': '>=', '=': '==', '≠': '!=', and: '&&', or: '||' };
      return n.op === '^' && n.a.t === 'un' ? `(${a})**${b}` : `${a}${['*', '/', '^'].includes(n.op) ? '' : ' '}${op[n.op] ?? n.op}${['*', '/', '^'].includes(n.op) ? '' : ' '}${b}`;
    }
  }
}

export const mathHTML = (p: Parsed, fn: string) =>
  `<i>${fn}</i>(<i>x</i>) = ${toHTML(p.body)}${p.cond ? `,&ensp;${toHTML(p.cond)}` : ''}`;
export const mathJS = (p: Parsed) => `x => ${p.cond ? `${toJS(p.cond)} ? ${toJS(p.body)} : null` : toJS(p.body)}`;

/** What code lines can call. */
export const HELPERS = { ...FUNCS, PI: Math.PI, pi: Math.PI, pow: Math.pow, mod: (a: number, b: number) => a - b * Math.floor(a / b) };
