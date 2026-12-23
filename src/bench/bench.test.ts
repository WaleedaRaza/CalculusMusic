import { describe, expect, it } from 'vitest';
import { CARDS, lineFromCard } from './bank';
import { parseSong } from './song';
import { compile, mathJS, noteToY, parse, yToNote } from './expr';
import { midi, midiNotes, wav, zip } from './files';
import { compileLine, RES, tabulate, TONES, type Line } from './lines';
import { parsePattern } from './pattern';
import { newVoice, render } from './synth';

const SEEDS = { kick: { src: 'K(x) = A*e^(-λ*(x mod 1)) - 2, x mod 1 < 1/2' }, bass: { src: 'B(x) = {C2, C2, Ab1, Bb1}[x/4], x mod 1 >= 1/2' }, lead: { src: 'L(x) = 1 + {0, 3, 7, 10, 12, 10, 7, 3}[2x]/12, 2x mod 1 < 0.7' } };
const env = { num: (k: string) => ({ A: 2.6, λ: 12 } as Record<string, number>)[k] ?? 1, len: () => 16 };
const f = (src: string) => compile(parse(src), env);
const line = (src: string, kind: Line['kind'] = 'math', shape: Line['shape'] = 'hold'): Line =>
  ({ id: 'a', name: 'a', fn: 'F', color: '#fff', kind, src, shape, tone: TONES.sine, gain: 1, mute: false, nums: { A: { v: 2.6, min: 0, max: 4, step: 0.1 }, λ: { v: 12, min: 4, max: 40, step: 1 } } });
const L16 = () => 16;
const table = (l: Line) => tabulate(l, compileLine(l, L16), 16);

describe('math lines', () => {
  it('reads notes as octaves from C3', () => {
    expect(noteToY('C3')).toBe(0);
    expect(noteToY('C4')).toBe(1);
    expect(noteToY('Ab1')).toBeCloseTo(-2 + 8 / 12);
    expect(yToNote(-1 - 4 / 12)).toBe('A♭1');
  });
  it('evaluates with the usual precedence', () => {
    expect(f('2 + 3*4^2')(0)).toBe(50);
    expect(f('-x^2')(3)).toBe(-9);
    expect(f('2x mod 1')(0.75)).toBeCloseTo(0.5);
    expect(f('2(x+1)')(2)).toBe(6);
    expect(f('⌊x⌋ + pi - π')(2.7)).toBe(2);
  });
  it('picks from lists and wraps around', () => {
    expect(f('{C2, C2, Ab1, Bb1}[x/4]')(9)).toBeCloseTo(-1 - 4 / 12);
    expect(f('{0, 3, 7}[x]')(4)).toBe(3);
  });
  it('is silent where the condition fails', () => {
    const k = f(SEEDS.kick.src);
    expect(k(0)).toBeCloseTo(0.6);
    expect(k(0.75)).toBeNull();
    expect(parse(SEEDS.kick.src).fn).toBe('K');
    expect(parse(SEEDS.kick.src).ids.sort()).toEqual(['A', 'λ']);
  });
  it('explains mistakes in plain words', () => {
    expect(() => parse('2 +')).toThrow('stops early');
    expect(() => parse('sin x')).toThrow('needs brackets');
  });
  it('writes itself as JavaScript', () => {
    expect(mathJS(parse('A*e^(-λ*(x mod 1)) - 2, x mod 1 < 1/2'))).toBe('x => x % 1 < 1/2 ? A*e**(-λ*(x % 1)) - 2 : null');
  });
});

describe('notes lines', () => {
  it('splits a bar evenly', () => {
    const p = parsePattern('C4 Eb4 G4 Bb4');
    expect(p.len).toBe(4);
    expect(p.evs.map((e) => [e.s, e.e])).toEqual([[0, 1], [1, 2], [2, 3], [3, 4]]);
  });
  it('handles rests, holds, groups, repeats and bars', () => {
    const p = parsePattern('[~ C2]*4 | C3 _ ~ D3');
    expect(p.len).toBe(8);
    expect(p.evs.slice(0, 2).map((e) => [e.s, e.e])).toEqual([[0.5, 1], [1.5, 2]]);
    expect(p.evs.slice(4).map((e) => [e.s, e.e])).toEqual([[4, 6], [7, 8]]);
    expect(() => parsePattern('C4 H2')).toThrow('not a note');
  });
});

describe('tables', () => {
  it('finds one note per kick and calls it a glide', () => {
    const t = table(line(SEEDS.kick.src, 'math', 'hit'));
    expect(t.segs.length).toBe(16);
    expect(t.glide).toBe(true);
    expect(t.midi).toBe(false);
  });
  it('sees steep slopes as slopes and jumps as new notes', () => {
    expect(table(line('4*e^(-40*(x mod 1)) - 2')).segs.length).toBe(16);
    expect(table(line('sin(8x)')).segs.length).toBe(1);
  });
  it('turns the bass and lead into MIDI notes', () => {
    const bass = table(line(SEEDS.bass.src));
    expect(bass.midi).toBe(true);
    expect(midiNotes(bass).slice(0, 2)).toEqual([{ start: 0.5, dur: 0.5, note: 36 }, { start: 1.5, dur: 0.5, note: 36 }]);
    const lead = table(line(SEEDS.lead.src));
    expect(lead.segs.length).toBe(32);
    expect(midiNotes(lead)[1].note).toBe(63);
  });
  it('re-triggers repeated notes and runs code lines', () => {
    expect(table(line('C4 C4 C4 C4', 'notes')).segs.length).toBe(16);
    expect(table(line('x => floor(x) % 2 ? 7/12 : 0', 'code')).segs.length).toBe(16);
    expect(compileLine(line('x => nope(', 'code'), L16).err).toBeTruthy();
  });
});

describe('sound and files', () => {
  it('renders a sine at the right pitch', () => {
    const t = table(line('A3')), sr = 48000, out = new Float32Array(sr);
    render(out, [newVoice({ id: 'a', y: t.y, env: t.env, on: t.on, tone: TONES.sine, gain: 1, mute: false })], 0, 150 / 60 / sr, 16, sr);
    let crossings = 0;
    for (let i = 1; i < sr; i++) if (out[i - 1] < 0 && out[i] >= 0) crossings++;
    expect(crossings).toBeGreaterThan(217);
    expect(crossings).toBeLessThan(223); // A3 = 220 Hz
    expect(t.n).toBe(16 * RES);
  });
  it('writes valid WAV, MIDI and zip headers', () => {
    const w = wav(new Float32Array(100), 48000);
    expect(String.fromCharCode(...w.slice(0, 4))).toBe('RIFF');
    expect(w.length).toBe(244);
    const m = midi([{ start: 0, dur: 1, note: 60 }], 150, 16, 'lead');
    expect(String.fromCharCode(...m.slice(0, 4))).toBe('MThd');
    expect(String.fromCharCode(...m.slice(14, 18))).toBe('MTrk');
    expect(new DataView(m.buffer).getUint32(18)).toBe(m.length - 22);
    expect(zip([{ name: 'a.txt', data: new Uint8Array([1, 2, 3]) }]).size).toBe(30 + 5 + 3 + 46 + 5 + 22);
  });
});

describe('bank, pieces and pasted songs', () => {
  it('every card reads and makes sound', () => {
    for (const c of CARDS) {
      const l = lineFromCard(c, []), cp = compileLine(l, L16);
      expect(cp.err, c.name).toBeUndefined();
      expect(tabulate(l, cp, 16).segs.length, c.name).toBeGreaterThan(0);
    }
  });
  it('edits a stretch: silence, repeat, reverse, move, bend, redraw', () => {
    const l = line(SEEDS.kick.src, 'math', 'hit');
    l.edits = [{ t: 'silence', a: 4, b: 5 }];
    expect(table(l).segs.length).toBe(15);
    l.edits = [{ t: 'repeat', a: 12, b: 12.5 }];
    expect(table(l).segs.length).toBe(12 + 8);
    const up = line('x/16'); up.edits = [{ t: 'reverse', a: 0, b: 16 }];
    expect(compileLine(up, L16).f(0)).toBeCloseTo(1, 3);
    up.edits = [{ t: 'move', a: 4, b: 8, dx: 1, dy: 1 }];
    const m = compileLine(up, L16).f;
    expect(m(4.5)).toBeNull();
    expect(m(8.5)).toBeCloseTo(7.5 / 16 + 1);
    expect(m(2)).toBeCloseTo(2 / 16);
    up.edits = [{ t: 'bend', a: 0, b: 4, h: 0.5 }];
    expect(compileLine(up, L16).f(2)).toBeCloseTo(2 / 16 + 0.5);
    expect(table(up).segs.length).toBe(1);
    const ys = new Array(256).fill(null); ys[16] = 1; ys[17] = 2;
    up.edits = [{ t: 'draw', ys }];
    const d = compileLine(up, L16).f;
    expect(d(1)).toBe(1);
    expect(d(1 + 1 / 32)).toBeCloseTo(1.5);
    expect(d(3)).toBeCloseTo(3 / 16);
    expect(table(line('', 'draw')).segs.length).toBe(0);
  });
  it('reads a pasted song', () => {
    const s = parseSong('tempo: 138\nkey: F minor\n\nline: kick\nmath: A*e^(-λ*(x mod 1)) + c\nA = 2.6 (punch), λ = 12, c = -2 (floor)\nsound: hard kick\n\nline: bass\nnotes: [~ C2]*4 | [~ Ab1]*4\nlevel: 0.5');
    expect(s.bpm).toBe(138);
    expect(s.root).toBe(5);
    expect(s.lines.map((l) => l.kind)).toEqual(['math', 'notes']);
    expect(s.lines[0].nums.A).toMatchObject({ v: 2.6, label: 'punch' });
    expect(s.lines[0].nums.c.v).toBe(-2);
    expect(s.lines[0].sound).toBe('hard kick');
    expect(s.lines[1].src).toBe('[~ C2]*4 | [~ Ab1]*4');
    expect(() => parseSong('hello')).toThrow('no lines');
  });
});
