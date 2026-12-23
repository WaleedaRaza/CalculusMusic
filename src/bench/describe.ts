// How a line is shown and explained: its three written forms, its spec strip, and the "Why" sentence.
import { mathHTML, mathJS, prettyNote, yToNote } from './expr';
import type { Compiled, Edit, Line, Table } from './lines';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const head = (l: Line) => `<i>${esc(l.fn)}</i>(<i>x</i>) = `;

export function formHTML(l: Line, c: Compiled, t: Table, view: 'math' | 'notes' | 'code', hot = ''): string {
  const h = form(l, c, t, view);
  return hot ? h.split(`<b data-k="${hot}">`).join(`<b class="hot" data-k="${hot}">`) : h;
}
function form(l: Line, c: Compiled, t: Table, view: 'math' | 'notes' | 'code'): string {
  if (c.err && l.kind !== 'draw') return `<span class="mono">${esc(l.src) || '&nbsp;'}</span>`;
  if (view === 'math') {
    if (l.kind === 'math' && c.parsed) return mathHTML(c.parsed, l.fn);
    if (l.kind === 'notes' && c.pattern) {
      const { evs, len } = c.pattern, w = len / evs.length;
      const even = evs.every((e, i) => Math.abs(e.s - i * w) < 1e-6 && Math.abs(e.e - e.s - w) < 1e-6);
      if (even && evs.length <= 16) {
        const per = evs.length / len, k = per === 1 ? '<i>x</i>' : per > 1 && per % 1 === 0 ? `${per}<i>x</i>` : `<i>x</i>/${+(1 / per).toFixed(3)}`;
        return `${head(l)}{${evs.map((e) => yToNote(e.y)).join(', ')}}<sub>⌊${k}⌋</sub>`;
      }
      return `${head(l)}<span class="mono">${esc(prettyNote(l.src))}</span>`;
    }
    if (l.kind === 'draw') return `${head(l)}<span class="mono">drawn by hand · ${t.segs.length} ${t.segs.length === 1 ? 'stroke' : 'strokes'}</span>`;
    return `${head(l)}<span class="mono">${esc(l.src)}</span>`;
  }
  if (view === 'notes') {
    if (l.kind === 'notes') return esc(prettyNote(l.src));
    if (!t.segs.length) return 'silent';
    if (!t.glide) return t.segs.slice(0, 8).map((s) => yToNote(s.y0)).join(' ') + (t.segs.length > 8 ? ` … · ${t.segs.length} notes per loop` : '');
    const s = t.segs[0];
    return `${yToNote(s.y0)} ${s.y1 < s.y0 ? '↘' : '↗'} ${yToNote(s.y1)}${t.segs.length > 1 ? ` · ${t.segs.length} times per loop` : ''}`;
  }
  if (l.kind === 'math' && c.parsed) return esc(mathJS(c.parsed));
  if (l.kind === 'notes') return esc(`seq("${l.src}")`);
  if (l.kind === 'draw') return 'drawn by hand';
  return esc(l.src);
}

export function specKind(l: Line, c: Compiled, t: Table): string {
  if (c.err) return 'not read yet';
  if (l.kind === 'draw') return t.glide ? 'drawn curve' : 'drawn steps';
  if (!t.segs.length) return 'silent';
  if (!t.glide) return t.segs.every((s) => Math.abs(s.y0 - t.segs[0].y0) < 1e-6) ? 'one note' : 'step function';
  const src = l.src;
  if (/exp\(|e\s*\^|e\*\*/.test(src)) return 'exp curve';
  if (/sin\(|cos\(/.test(src)) return 'wave';
  if (/\^\s*2|\*\*\s*2/.test(src)) return 'quadratic';
  return 'glide';
}

export function specRange(t: Table): string {
  if (!t.segs.length) return '–';
  if (t.glide) { const s = t.segs[0]; return `${yToNote(s.y0)} → ${yToNote(s.y1)}`; }
  const lo = Math.min(...t.segs.map((s) => s.lo)), hi = Math.max(...t.segs.map((s) => s.hi));
  return lo === hi ? yToNote(lo) : `${yToNote(lo)} – ${yToNote(hi)}`;
}

const SHAPE_WHY = {
  long: 'A long hit starts at full volume and rings for about a beat. It is the tail of an 808.',
  hit: 'Shape is loudness over time. A hit starts at full volume and is gone within half a beat, which leaves room for whatever plays next.',
  pluck: 'Each note is a pluck: loud at the start, fading fast. Short notes stay clear even when many fit in one bar.',
  hold: 'Each note stays near full volume until the next one. Held notes fill the space, which suits a bass line.',
  swell: 'Each note starts silent and grows until it ends, so it arrives without a sudden entrance. This is how a build creeps in.',
};

function toneWhy(h: number[]): string {
  const rest = h.slice(1), even = [h[1], h[3], h[5], h[7]], odd = [h[2], h[4], h[6]];
  if (rest.every((v) => v < 0.15)) return 'Tone is the mix of harmonics. This is almost a pure sine: one tall bar, so it sounds round and not buzzy.';
  if (even.every((v) => v < 0.05) && odd.some((v) => v > 0.1)) return 'Only the odd harmonics are here. Skipping the even ones gives a hollow, square-wave sound.';
  if (rest.every((v) => v > 0.08) && h.every((v, i) => i === 0 || v <= h[i - 1] + 0.01)) return 'Every harmonic is present, each quieter than the last, like 1/n. That staircase is a saw wave: bright and buzzy.';
  return 'Tone is the mix of harmonics: whole-number multiples of the pitch, played together. Taller bars on the right make a brighter sound. Drag any bar.';
}

const SAMPLE = (l: Line) => `This line plays your sound “${l.sample!.name}”. Its first note plays the file unchanged; higher notes play it faster.`;

export function why(l: Line, c: Compiled, t: Table, lens: 'pitch' | 'shape' | 'tone'): string {
  if (c.err) return c.err === 'empty' ? 'This line is empty. Type a formula for it below.' : `This line can't be read yet: ${c.err}. You are still hearing the last version that worked.`;
  if (l.sample && lens !== 'pitch') return SAMPLE(l);
  if (lens === 'shape') return SHAPE_WHY[l.shape];
  if (lens === 'tone') return toneWhy(l.tone);
  if (l.why && l.whySrc === l.src && lens === 'pitch') return l.why;
  if (!t.segs.length) return l.kind === 'draw' ? 'Pick the pencil below and drag in the box to draw this line. Right-drag rubs out.' : `${l.fn} is silent for the whole loop.`;
  if (t.midi) return `${l.fn} is a step function: its slope is zero wherever it sounds. Flat steps are held notes, so any synth in Logic can play this line.`;
  if (!t.glide) return `${l.fn} holds its notes flat, but they sit between piano keys, so it is sent as audio and not as MIDI notes.`;
  const d = Math.max(...t.segs.map((s) => s.hi - s.lo));
  return `${l.fn} glides: it moves ${d.toFixed(1)} octaves inside one note. A glide falls between piano keys, so it is sent as audio and not as MIDI notes.`;
}

const nb = (v: number) => String(+v.toFixed(2));
/** What one edit did, written as math, and in plain words for its tooltip. */
export function editHTML(e: Edit, fn: string): [string, string] {
  const F = `<i>${esc(fn)}</i>`, x = '<i>x</i>', on = (a: number, b: number) => `,&ensp;${nb(a)} ≤ ${x} &lt; ${nb(b)}`;
  switch (e.t) {
    case 'silence': return [`${F}(${x}) = silent${on(e.a, e.b)}`, `Silent from beat ${nb(e.a)} to ${nb(e.b)}. A condition switches the line off there.`];
    case 'repeat': { const L = nb(e.b - e.a); return [`${F}(${x}) → ${F}(${e.a ? `${nb(e.a)} + (${x} − ${nb(e.a)}) mod ${L}` : `${x} mod ${L}`}),&ensp;${x} ≥ ${nb(e.a)}`, `Beats ${nb(e.a)} to ${nb(e.b)} repeat to the end of the loop. mod wraps time back to the start of the stretch.`]; }
    case 'reverse': return [`${F}(${x}) → ${F}(${nb(e.a + e.b)} − ${x})${on(e.a, e.b)}`, `Beats ${nb(e.a)} to ${nb(e.b)} play backwards. Negating x runs time the other way.`];
    case 'move': {
      const dx = e.dx ? ` ${e.dx > 0 ? '−' : '+'} ${nb(Math.abs(e.dx))}` : '', st = Math.round(e.dy * 12), dy = st ? ` ${st > 0 ? '+' : '−'} ${Math.abs(st)}/12` : '';
      return [`${F}(${x}) → ${F}(${x}${dx})${dy}${on(e.a + e.dx, e.b + e.dx)}`, `${e.dx ? `Moved ${nb(Math.abs(e.dx))} of a beat ${e.dx > 0 ? 'later' : 'earlier'}. Subtracting from x shifts a curve to the right. ` : ''}${st ? `Moved ${Math.abs(st)} piano ${Math.abs(st) === 1 ? 'key' : 'keys'} ${st > 0 ? 'up' : 'down'}. Adding to the result shifts it up.` : ''}`];
    }
    case 'bend': { const st = Math.round(e.h * 12); return [`${F}(${x}) → ${F}(${x}) ${st > 0 ? '+' : '−'} ${Math.abs(st)}/12·sin<sup>2</sup>(π(${x} − ${nb(e.a)})/${nb(e.b - e.a)})${on(e.a, e.b)}`, `A smooth bump added to this stretch: ${Math.abs(st)} keys ${st > 0 ? 'up' : 'down'} at the middle, nothing at the ends.`]; }
    case 'draw': { const n = e.ys.filter((v) => v !== null).length; return [`${F}(${x}) = drawn by hand over ${nb(n / 16)} ${n === 16 ? 'beat' : 'beats'}`, 'A hand-drawn stretch has no formula, so the line becomes piecewise: formula, drawing, formula.']; }
  }
}
