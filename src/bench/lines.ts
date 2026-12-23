// A line is a rule for pitch over time. Whatever it was written as (math, notes, code, drawn),
// it is sampled into a table that the graph, the speaker and the exports all read.
import { compile, HELPERS, noteToY, parse, type Env, type Parsed } from './expr';
import { eventAt, parsePattern, type Pattern } from './pattern';

export const RES = 256; // table samples per beat
export const DRAW_RES = 16; // drawn cells per beat

export type Kind = 'math' | 'notes' | 'code' | 'draw';
export type Shape = 'hit' | 'long' | 'pluck' | 'hold' | 'swell';
export interface Num { v: number; min: number; max: number; step: number; label?: string }
/** A change made to a stretch of a line, from beat a to beat b. Edits apply in order, each on top of the last. */
export type Edit =
  | { t: 'silence'; a: number; b: number }
  | { t: 'repeat'; a: number; b: number }                       // the stretch repeats to the end of the loop
  | { t: 'reverse'; a: number; b: number }
  | { t: 'move'; a: number; b: number; dx: number; dy: number } // later by dx beats, higher by dy octaves
  | { t: 'bend'; a: number; b: number; h: number }              // a smooth bump, h octaves at its middle
  | { t: 'draw'; ys: (number | null)[]; snap?: boolean };        // drawn by hand; null cells show the line underneath
export interface Line {
  id: string; name: string; fn: string; color: string; kind: Kind; src: string;
  ys?: (number | null)[]; snap?: boolean; // old saves only; now a draw edit
  edits?: Edit[];
  shape: Shape; tone: number[]; gain: number; mute: boolean;
  nums: Record<string, Num>; sound?: string; sample?: { id: string; name: string };
  why?: string; whySrc?: string; // a card's explanation, kept while its formula is unchanged
}
export interface Compiled {
  f: (x: number) => number | null;
  ev?: (x: number) => number; // which note x belongs to; a change always starts a new note
  err?: string; parsed?: Parsed; pattern?: Pattern; ids: string[];
}
export interface Seg { a: number; b: number; y0: number; y1: number; lo: number; hi: number }
export interface Table { n: number; y: Float32Array; env: Float32Array; on: Uint8Array; segs: Seg[]; glide: boolean; midi: boolean }

const SILENT: Compiled['f'] = () => null;
const JSWORDS = new Set('x Math null true false undefined NaN Infinity return if else const let var function typeof new len'.split(' '));
const ID = /[A-Za-z_$\u0370-\u03FF][\w$\u0370-\u03FF]*/g;

const seq = (s: string) => { const pt = parsePattern(s); return (x: number) => { const i = eventAt(pt, x); return i < 0 ? null : pt.evs[i].y; }; };
const SCOPE: Record<string, unknown> = {
  ...HELPERS, seq, note: (s: string) => noteToY(s),
  pick: (l: number[], i: number) => l[((Math.floor(i + 1e-9) % l.length) + l.length) % l.length],
};

function compileCode(src: string, env: Env): Compiled {
  const bare = src.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""');
  const local = new Set<string>();
  for (const m of bare.matchAll(/(?:const|let|var)\s+([\w$\u0370-\u03FF]+)|([\w$\u0370-\u03FF]+)\s*\)?\s*=>/g)) local.add(m[1] ?? m[2]);
  const ids = new Set<string>();
  for (const m of bare.matchAll(ID)) {
    const s = m[0];
    if (bare[m.index - 1] !== '.' && !JSWORDS.has(s) && !(s in SCOPE) && !local.has(s)) ids.add(s);
  }
  const names = Object.keys(SCOPE);
  const make = new Function('$s', '$n', '$len',
    `"use strict"; const {${names.join(',')}} = $s; return (x) => { const len = $len()${[...ids].map((i) => `, ${i} = $n(${JSON.stringify(i)})`).join('')}; const r = (${src}); return typeof r === "function" ? r(x) : r; }`);
  const raw = make(SCOPE, env.num, env.len) as (x: number) => unknown;
  raw(0); raw(1.37); // surface mistakes now, not in the middle of a loop
  return { ids: [...ids], f: (x) => { try { const y = raw(x); return typeof y === 'number' && Number.isFinite(y) ? y : null; } catch { return null; } } };
}

type Fn = (x: number) => number | null;
type Ev = (x: number) => number;

/** One edit wrapped around the line so far. Time edits read the line somewhere else; value edits change what comes back. */
function applyEdit(e: Edit, f: Fn, ev: Ev, i: number, len: () => number): [Fn, Ev] {
  const salt = (i + 1) * 1e6;
  switch (e.t) {
    case 'silence': return [(x) => (x >= e.a && x < e.b ? null : f(x)), ev];
    case 'repeat': {
      const L = e.b - e.a, m = (x: number) => e.a + (x - e.a) - L * Math.floor((x - e.a) / L + 1e-9);
      return [(x) => (x < e.a ? f(x) : f(m(x))), (x) => (x < e.a ? ev(x) : ev(m(x)) + salt + 31 * Math.floor((x - e.a) / L + 1e-9))];
    }
    case 'reverse': { const m = (x: number) => e.a + e.b - x - 1e-6; return [(x) => (x >= e.a && x < e.b ? f(m(x)) : f(x)), (x) => (x >= e.a && x < e.b ? ev(m(x)) + salt : ev(x))]; }
    case 'move': {
      const to = (x: number) => x >= e.a + e.dx && x < e.b + e.dx, from = (x: number) => e.dx !== 0 && x >= e.a && x < e.b;
      return [(x) => { if (to(x)) { const y = f(x - e.dx); return y === null ? null : y + e.dy; } return from(x) ? null : f(x); },
        (x) => (to(x) ? ev(x - e.dx) + salt : ev(x))];
    }
    case 'bend': return [(x) => { const y = f(x); if (y === null || x < e.a || x >= e.b) return y; const s = Math.sin((Math.PI * (x - e.a)) / (e.b - e.a)); return y + e.h * s * s; }, ev];
    case 'draw': {
      const ys = e.ys, n = ys.length, run = new Int32Array(n); // a run of drawn cells (same value, if snapped) is one note
      for (let k = 1; k < n; k++) run[k] = ys[k] !== null && ys[k - 1] !== null && (!e.snap || ys[k] === ys[k - 1]) ? run[k - 1] : k;
      const cell = (x: number) => Math.floor(x * DRAW_RES + 1e-9);
      return [(x) => {
        const k = cell(x), a = k < n ? ys[k] : null;
        if (a === null || a === undefined) return f(x);
        const b = k + 1 < n ? ys[k + 1] : null;
        return e.snap || b === null ? a : a + (b - a) * (x * DRAW_RES - k);
      }, (x) => { const k = cell(x); return k < n && ys[k] !== null ? salt + run[k] : ev(x); }];
    }
  }
}

export function compileLine(l: Line, len: () => number): Compiled {
  const env: Env = { num: (k) => l.nums?.[k]?.v ?? 1, len };
  const c = compileRaw(l, env);
  let f = c.f, ev: Ev = c.ev ?? (() => 0);
  (l.edits ?? []).forEach((e, i) => { [f, ev] = applyEdit(e, f, ev, i, len); });
  return { ...c, f, ev };
}

function compileRaw(l: Line, env: Env): Compiled {
  try {
    if (l.kind === 'draw') return { f: SILENT, ids: [] };
    if (!l.src.trim()) return { f: SILENT, ids: [], err: 'empty' };
    if (l.kind === 'math') { const parsed = parse(l.src); return { f: compile(parsed, env), parsed, ids: parsed.ids }; }
    if (l.kind === 'notes') {
      const pt = parsePattern(l.src), n = pt.evs.length;
      return {
        pattern: pt, ids: [],
        f: (x) => { const i = eventAt(pt, x); return i < 0 ? null : pt.evs[i].y; },
        ev: (x) => { const i = eventAt(pt, x); return i < 0 ? -1 : i + n * Math.floor(x / pt.len); },
      };
    }
    return compileCode(l.src, env);
  } catch (e) {
    return { f: SILENT, ids: [], err: (e as Error).message.replace(/^.*?Error: /, '') };
  }
}

/** Is the change between a and b a real jump (a new note), or just a steep slope? */
function isJump(f: Compiled['f'], a: number, b: number): boolean {
  let fa = f(a), fb = f(b);
  if (fa === null || fb === null) return true;
  const d0 = Math.abs(fb - fa);
  for (let i = 0; i < 9; i++) {
    const m = (a + b) / 2, fm = f(m);
    if (fm === null) return true;
    if (Math.abs(fm - fa) > Math.abs(fb - fm)) { b = m; fb = fm; } else { a = m; fa = fm; }
  }
  return Math.abs(fb - fa) > 0.5 * d0;
}

const ENV: Record<Shape, (u: number, len: number) => number> = {
  hit: (u) => Math.exp(-5 * u),
  long: (u) => Math.exp(-2 * u),
  pluck: (u) => Math.exp(-6 * u),
  hold: (u, len) => 1 - 0.45 * Math.min(1, u / len),
  swell: (u, len) => Math.min(1, u / len),
};

export function tabulate(l: Line, c: Compiled, beats: number): Table {
  const n = beats * RES, y = new Float32Array(n), env = new Float32Array(n), on = new Uint8Array(n), evs = c.ev ? new Float64Array(n) : null;
  for (let k = 0; k < n; k++) { const v = c.f(k / RES); y[k] = v === null ? NaN : v; if (evs) evs[k] = c.ev!(k / RES); }
  for (let k = 0; k < n; k++) {
    if (y[k] !== y[k]) continue;
    const j = (k + n - 1) % n;
    if (y[j] !== y[j]) on[k] = 1;
    else if (evs && evs[k] !== evs[j]) on[k] = 1;
    else if (Math.abs(y[k] - y[j]) > 0.004) on[k] = +(k === 0 || isJump(c.f, j / RES, k / RES));
  }
  const segs: Seg[] = [];
  let glide = false, midi = true;
  for (let k = 0; k < n;) {
    if (y[k] !== y[k]) { k++; continue; }
    let b = k + 1, lo = y[k], hi = y[k];
    while (b < n && y[b] === y[b] && !on[b]) { lo = Math.min(lo, y[b]); hi = Math.max(hi, y[b]); b++; }
    segs.push({ a: k, b, y0: y[k], y1: y[b - 1], lo, hi });
    if (hi - lo > 0.01) glide = true;
    if (hi - lo > 0.01 || Math.abs(y[k] * 12 - Math.round(y[k] * 12)) > 0.1) midi = false;
    const len = (b - k) / RES, shape = ENV[l.shape] ?? ENV.hold;
    for (let i = k; i < b; i++) env[i] = shape((i - k) / RES, len);
    k = b;
  }
  // A note that runs through the loop point is one note, not two.
  if (segs.length > 1 && !on[0] && y[0] === y[0] && segs[segs.length - 1].b === n) {
    const first = segs[0], last = segs[segs.length - 1], len = (first.b + n - last.a) / RES, shape = ENV[l.shape] ?? ENV.hold;
    for (let i = 0; i < first.b; i++) env[i] = shape((i + n - last.a) / RES, len);
    for (let i = last.a; i < n; i++) env[i] = shape((i - last.a) / RES, len);
  }
  return { n, y, env, on, segs, glide, midi: midi && segs.length > 0 };
}

export const TONES: Record<string, number[]> = {
  sine: [1, 0, 0, 0, 0, 0, 0, 0],
  round: [1, 0.1, 0.03, 0, 0, 0, 0, 0],
  soft: [1, 0.4, 0.25, 0.15, 0.1, 0.06, 0.03, 0],
  square: [1, 0, 0.33, 0, 0.2, 0, 0.14, 0],
  saw: [1, 0.5, 0.33, 0.25, 0.2, 0.17, 0.14, 0.12],
};
export const SHAPES: Shape[] = ['hit', 'long', 'pluck', 'hold', 'swell'];
export const COLORS = ['#ffd400', '#2f6bff', '#ff2a1f', '#00c853', '#f1f3f5', '#ff7a00', '#00b8d9', '#c64bff'];

export const hz = (y: number) => 130.81 * Math.pow(2, y);
