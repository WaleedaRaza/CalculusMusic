// Notes lines. "C4 Eb4 G4 Bb4" splits one bar evenly between its notes.
//   |        next bar            ~   rest            _   hold the note before
//   [a b]    share one slot      a*4 repeat inside the slot
import { noteToY } from './expr';

export interface Ev { s: number; e: number; y: number }
export interface Pattern { evs: Ev[]; len: number }

type Item = { rep: number } & ({ k: 'rest' | 'hold' } | { k: 'note'; y: number } | { k: 'seq'; items: Item[] });

export function parsePattern(src: string): Pattern {
  const toks = src.match(/\[|\]|\||[^\s[\]|]+/g) ?? [];
  let p = 0;
  const seq = (close: boolean): Item[] => {
    const items: Item[] = [];
    while (p < toks.length && toks[p] !== '|' && toks[p] !== ']') {
      let t = toks[p++], item: Item;
      if (t === '[') {
        item = { k: 'seq', items: seq(true), rep: 1 };
        if (toks[p++] !== ']') throw new Error('a [ is never closed');
        const m = /^\*(\d+)$/.exec(toks[p] ?? '');
        if (m) { item.rep = +m[1]; p++; }
      } else {
        let rep = 1;
        const m = /^(.+)\*(\d+)$/.exec(t);
        if (m) { t = m[1]; rep = +m[2]; }
        if (t === '~') item = { k: 'rest', rep };
        else if (t === '_') item = { k: 'hold', rep };
        else {
          const y = noteToY(t) ?? (/^-?\d+(\.\d+)?$/.test(t) ? +t / 12 : null);
          if (y === null) throw new Error(`“${t}” is not a note. Try C4, Eb2, ~ for a rest`);
          item = { k: 'note', y, rep };
        }
      }
      if (item.rep < 1 || item.rep > 64) throw new Error('repeat between 1 and 64 times');
      items.push(item);
    }
    if (!close && toks[p] === ']') throw new Error('a ] has no [ before it');
    return items;
  };
  const bars: Item[][] = [];
  for (;;) {
    bars.push(seq(false));
    if (p >= toks.length) break;
    p++; // the |
  }
  while (bars.length > 1 && !bars[bars.length - 1].length) bars.pop();
  if (!bars.some((b) => b.length)) throw new Error('write some notes, like C4 Eb4 G4');

  const evs: Ev[] = [];
  const place = (items: Item[], s: number, e: number) => {
    const w = (e - s) / items.length;
    items.forEach((it, i) => {
      const a = s + i * w, r = w / it.rep;
      for (let k = 0; k < it.rep; k++) {
        const s1 = a + k * r, e1 = s1 + r;
        if (it.k === 'note') evs.push({ s: s1, e: e1, y: it.y });
        else if (it.k === 'hold') { if (evs.length && Math.abs(evs[evs.length - 1].e - s1) < 1e-9) evs[evs.length - 1].e = e1; }
        else if (it.k === 'seq') place(it.items, s1, e1);
      }
    });
  };
  bars.forEach((b, i) => b.length && place(b, i * 4, i * 4 + 4));
  return { evs, len: bars.length * 4 };
}

/** Index of the note sounding at x, or -1. The pattern repeats forever. */
export function eventAt(pt: Pattern, x: number): number {
  const m = x - pt.len * Math.floor(x / pt.len);
  let lo = 0, hi = pt.evs.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, ev = pt.evs[mid];
    if (m < ev.s - 1e-9) hi = mid - 1;
    else if (m >= ev.e - 1e-9) lo = mid + 1;
    else return mid;
  }
  return -1;
}
