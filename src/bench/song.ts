// A whole project as plain text, so an AI (or you) can write one and paste it in.
import { SOUNDS, soundOf } from './bank';
import { NOTE } from './expr';
import { COLORS, type Kind, type Line } from './lines';

export interface Song { bpm?: number; bars?: number; root?: number; mode?: 'minor' | 'major'; name?: string; lines: Line[] }

const uid = () => Math.random().toString(36).slice(2, 9);
const KINDS = ['math', 'notes', 'code'];

export function parseSong(text: string): Song {
  const song: Song = { lines: [] };
  let cur: Line | null = null;
  for (const raw of text.replace(/```\w*/g, '').split(/\r?\n/)) {
    const row = raw.trim();
    if (!row || row.startsWith('#') || row.startsWith('//')) continue;
    const m = /^([A-Za-z]+)\s*:\s*(.*)$/.exec(row), key = m?.[1].toLowerCase(), val = m?.[2].trim() ?? '';
    if (key === 'line') {
      const used = new Set(song.lines.map((l) => l.fn)), first = (/[A-Za-z]/.exec(val)?.[0] ?? 'F').toUpperCase();
      cur = { id: uid(), name: val || 'line ' + (song.lines.length + 1), fn: !used.has(first) ? first : [...'FGHJKLMNPQRSTUVW'].find((ch) => !used.has(ch)) ?? first, color: COLORS[song.lines.length % COLORS.length], kind: 'math', src: '', shape: 'hold', tone: [...SOUNDS[8].tone], gain: 0.35, mute: false, nums: {} };
      song.lines.push(cur);
    } else if (!cur) {
      if (key === 'tempo' || key === 'bpm') song.bpm = parseFloat(val);
      else if (key === 'bars') song.bars = [4, 8, 16].includes(+val) ? +val : 4;
      else if (key === 'name' || key === 'song') song.name = val;
      else if (key === 'key') { const k = /^([A-G][b#♭♯]?)\s*(minor|major)?/i.exec(val); if (k) { const i = NOTE.indexOf(k[1][0].toUpperCase() + k[1].slice(1).replace('b', '♭')); song.root = i < 0 ? 0 : i; song.mode = /major/i.test(val) ? 'major' : 'minor'; } }
    } else if (key && KINDS.includes(key)) { cur.kind = key as Kind; cur.src = val; }
    else if (key === 'sound') { const s = soundOf(val.toLowerCase()); if (s) { cur.sound = s.id; cur.shape = s.shape; cur.tone = [...s.tone]; } }
    else if (key === 'level') cur.gain = Math.min(1, Math.max(0, parseFloat(val) || 0.35));
    else if (/^[^=:]+=/.test(row)) {
      // "A = 2.6 (punch), λ = 12 (snap)"
      for (const part of row.split(',')) {
        const k = /^\s*([^\s=]+)\s*=\s*(-?[\d.]+)\s*(?:\(([^)]*)\))?/.exec(part);
        if (!k) continue;
        const v = +k[2], span = Math.max(1, Math.abs(v) * 2);
        cur.nums[k[1]] = { v, min: v < 0 ? +(v - span).toFixed(2) : 0, max: +(Math.abs(v) + span).toFixed(2), step: Math.abs(v) >= 10 ? 1 : Math.abs(v) < 0.2 && v !== 0 ? 0.01 : 0.05, label: k[3]?.trim() || undefined };
      }
    }
  }
  song.lines = song.lines.filter((l) => l.src);
  if (!song.lines.length) throw new Error('I found no lines. Each one needs "line: name" and then "math:", "notes:" or "code:".');
  return song;
}

export function songText(name: string, bpm: number, bars: number, root: number, mode: string, lines: Line[]): string {
  return [`name: ${name}`, `tempo: ${bpm}`, `bars: ${bars}`, `key: ${NOTE[root]} ${mode}`,
    ...lines.flatMap((l) => ['', `line: ${l.name}`, `${l.kind === 'draw' ? '# drawn by hand, not included' : `${l.kind}: ${l.src}`}`,
      ...(Object.keys(l.nums).length ? [Object.entries(l.nums).map(([k, v]) => `${k} = ${v.v}${v.label ? ` (${v.label})` : ''}`).join(', ')] : []),
      ...(l.sound ? [`sound: ${l.sound}`] : []), `level: ${l.gain}`])].join('\n');
}

/** What to tell an AI so that its answer can be pasted straight in. */
export const AI_BRIEF = `Write a song for Sound Bench, a tool where every sound is a line: pitch as a function of time.

x is time in beats (4 beats per bar). The value is pitch in octaves from C3: 0 = C3, 1 = C4, -1 = C2, and 1/12 is one piano key. The loop is 4, 8 or 16 bars and repeats.

Answer with only this format, no commentary:

name: my song
tempo: 150
bars: 4
key: C minor

line: kick
math: A*e^(-λ*(x mod 1)) + c, x mod 1 < 1/2
A = 2.6 (punch), λ = 12 (snap), c = -2 (floor)
sound: sub kick
level: 1

line: bass
notes: [~ C2]*4 | [~ C2]*4 | [~ Ab1]*4 | [~ Bb1]*4
sound: saw bass
level: 0.5

Rules for each line. Use exactly one of math, notes or code.
- math: a formula in x. After a comma you may add a condition; the line is silent where it is false.
  Operators: + - * / ^ mod, comparisons < <= > >= =, and, or. Implicit multiplication like 2x is fine.
  Functions: sin cos tan exp ln sqrt abs floor ceil round min max sign frac clamp noise. Constants: pi, e. len is the loop length in beats.
  Lists pick by index and wrap around: {C2, C2, Ab1, Bb1}[x/4] gives one note per bar. Note names like C4 or Eb2 are numbers.
  Any other letter is a knob. Give each knob a value and a sound name on the next row: A = 2.6 (punch).
- notes: one bar split evenly between its notes. ~ is a rest, _ holds the note before, [a b] shares one slot, a*4 repeats, | starts the next bar.
- code: a JavaScript arrow function x => pitch, or null for silence.
- sound: one of ${SOUNDS.map((s) => s.name).join(', ')}.
- level: 0 to 1. Kicks near 1, bass near 0.5, leads and effects near 0.25.

Make the lines look different from each other: decays, steps, sines, ramps, S-curves. Use 4 to 8 lines.

The song I want: `;
