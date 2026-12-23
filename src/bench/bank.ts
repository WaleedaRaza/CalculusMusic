// The bank: curves named for how they sound, the sounds a line can be tried with, and starting templates.
import { COLORS, TONES, type Line, type Num, type Shape } from './lines';

export type Role = 'drums' | 'basses' | 'leads' | 'risers' | 'fx';
export const ROLES: Role[] = ['drums', 'basses', 'leads', 'risers', 'fx'];

export interface Sound { id: string; name: string; role: Role; shape: Shape; tone: number[] }
const snd = (role: Role, name: string, shape: Shape, tone: number[]): Sound => ({ id: name, name, role, shape, tone });
export const SOUNDS: Sound[] = [
  snd('drums', 'sub kick', 'hit', TONES.round),
  snd('drums', 'hard kick', 'hit', [1, 0.5, 0.3, 0.2, 0.1, 0, 0, 0]),
  snd('drums', '808 boom', 'long', [1, 0.25, 0.08, 0, 0, 0, 0, 0]),
  snd('drums', 'snare crack', 'hit', [0.6, 0.5, 0.7, 0.4, 0.6, 0.5, 0.4, 0.5]),
  snd('basses', 'saw bass', 'hold', TONES.saw),
  snd('basses', 'square bass', 'hold', TONES.square),
  snd('basses', 'sub bass', 'hold', [1, 0.15, 0, 0, 0, 0, 0, 0]),
  snd('basses', 'pluck bass', 'pluck', TONES.saw),
  snd('leads', 'square pluck', 'pluck', TONES.square),
  snd('leads', 'saw lead', 'hold', TONES.saw),
  snd('leads', 'soft keys', 'pluck', TONES.soft),
  snd('leads', 'pure tone', 'hold', TONES.sine),
  snd('risers', 'soft swell', 'swell', TONES.soft),
  snd('risers', 'bright swell', 'swell', TONES.saw),
  snd('fx', 'steady tone', 'hold', TONES.soft),
  snd('fx', 'buzzy tone', 'hold', TONES.saw),
];
export const soundOf = (id?: string) => SOUNDS.find((s) => s.id === id);

export interface Card {
  id: string; name: string; role: Role; kind: 'math' | 'notes' | 'code'; src: string;
  nums?: Record<string, Num>; sound: string; why?: string; gain?: number; mine?: boolean;
}
const n = (label: string, v: number, min: number, max: number, step: number): Num => ({ label, v, min, max, step });
const card = (role: Role, name: string, sound: string, src: string, nums: Record<string, Num> = {}, why = '', kind: Card['kind'] = 'math', gain?: number): Card =>
  ({ id: name, name, role, kind, src, nums, sound, why, gain });

const floor = n('floor', -2, -2.5, -1, 0.05), center = (v: number) => n('center', v, -2, 2, 0.05);
export const CARDS: Card[] = [
  card('drums', 'Kick drop', 'sub kick', 'A*e^(-λ*(x mod 1)) + c, x mod 1 < 1/2', { A: n('punch', 2.6, 0.5, 4, 0.1), λ: n('snap', 12, 4, 40, 1), c: floor },
    'Exponential decay: the pitch falls fast at first, then slower. The fast part is the click, the slow part is the thump.', 'math', 1),
  card('drums', 'Laser kick', 'hard kick', 'c + A/(1 + λ*(x mod 1))^2, x mod 1 < 1/2', { A: n('punch', 3.6, 0.5, 4.5, 0.1), λ: n('snap', 9, 2, 30, 1), c: floor },
    'A fraction instead of e: it drops even harder at the start and has a longer tail, which sounds like a zap.', 'math', 0.8),
  card('drums', 'Rolling kick', 'sub kick', 'A*e^(-λ*(x mod g)) + c', { A: n('punch', 2.2, 0.5, 4, 0.1), λ: n('snap', 16, 4, 40, 1), c: floor, g: n('gap', 0.5, 0.25, 1, 0.25) },
    'x mod g restarts the fall every g beats. Halve the gap and the kick plays twice as often.', 'math', 0.9),
  card('drums', 'Snare buzz', 'snare crack', 'c + A*e^(-λ*(x mod 2 - 1)) + B*sin(2*pi*f*x), x mod 2 >= 1 and x mod 2 < 1.3', { c: center(0.4), A: n('body', 0.8, 0, 2, 0.1), λ: n('snap', 14, 4, 40, 1), B: n('buzz', 0.12, 0, 0.5, 0.01), f: n('grit', 23, 5, 40, 1) },
    'A decay plus a fast sine. The sine shakes the pitch so quickly that the ear hears noise instead of a note.', 'math', 0.5),
  card('basses', 'Offbeat bass', 'saw bass', '[~ C2]*4', {}, 'A rest, then a note, four times a bar. The bass plays in the gap the kick leaves.', 'notes', 0.5),
  card('basses', 'Walking bass', 'saw bass', '{C2, C2, Ab1, Bb1}[x/4], x mod 1 >= 1/2', {},
    'A step function: one note per bar, picked from a list. Flat steps are held notes, so any synth in Logic can play it.', 'math', 0.5),
  card('basses', 'Pulse bass', 'pluck bass', 'C2*8', {}, 'Eight even notes in a bar. Change one to make a riff.', 'notes', 0.5),
  card('basses', 'Wobble drop', 'saw bass', 'c + A*e^(-λ*(x mod p))*sin(2*pi*f*(x mod p))', { c: center(-1), A: n('depth', 0.8, 0, 1.5, 0.05), λ: n('decay', 1.5, 0, 6, 0.1), f: n('wobble', 3, 0.5, 8, 0.5), p: n('every', 2, 1, 4, 1) },
    'A sine wave multiplied by a decay: it swings wide, then settles. This is a damped oscillation, like a plucked ruler.', 'math', 0.4),
  card('leads', 'Staircase melody', 'square pluck', '1 + {0, 3, 7, 12}[x]/12', {}, 'One step per beat. Dividing by 12 turns piano keys into octaves.', 'math', 0.26),
  card('leads', 'Arpeggio', 'square pluck', '1 + {0, 3, 7, 10, 12, 10, 7, 3}[2x]/12, 2x mod 1 < 0.7', {},
    'An arpeggio plays a chord one note at a time. 3/12, 7/12 and 10/12 above C are E♭, G and B♭.', 'math', 0.28),
  card('leads', 'Trill', 'square pluck', 'c + A*(floor(x/p) mod 2)/12', { c: center(1.5), A: n('interval', 2, 1, 12, 1), p: n('speed', 0.25, 0.125, 1, 0.125) },
    'floor(x/p) mod 2 flips between 0 and 1, so the line hops between two notes.', 'math', 0.2),
  card('leads', 'Vibrato note', 'pure tone', 'c + A*sin(2*pi*f*x)', { c: center(1), A: n('width', 0.04, 0, 0.2, 0.01), f: n('rate', 3, 0.5, 8, 0.5) },
    'A tiny sine wave added to a held note. Small width sounds like a singer; large width becomes a siren.', 'math', 0.25),
  card('leads', 'Random steps', 'soft keys', 'c + floor(A*noise(floor(x/s)))/12', { c: center(0.5), A: n('range', 12, 2, 24, 1), s: n('step', 0.5, 0.25, 2, 0.25) },
    'noise gives the same "random" number for the same step, so the melody is unpredictable but repeats exactly.', 'math', 0.26),
  card('risers', 'Riser', 'soft swell', 'a + r*((x - len + 4)/4)^p, x >= len - 4', { a: n('start', -0.6, -2, 1, 0.1), r: n('rise', 2.7, 0.5, 4, 0.1), p: n('curve', 2, 0.5, 4, 0.1) },
    'A power curve in the last bar. With curve = 2 it is a parabola: it climbs slowly, then rushes, which builds tension.', 'math', 0.3),
  card('risers', 'Swell', 'soft swell', 'c + A*(1 - e^(-λ*(x mod 4)))', { c: center(0), A: n('height', 1.5, 0.2, 3, 0.1), λ: n('speed', 1, 0.2, 5, 0.1) },
    'The kick formula turned upside down: it rises fast, then levels off.', 'math', 0.3),
  card('fx', 'Siren', 'steady tone', 'c + A*sin(2*pi*x/p)', { c: center(0.8), A: n('depth', 0.5, 0, 1.5, 0.05), p: n('period', 2, 0.25, 8, 0.25) },
    'A sine wave as pitch: A is how far it swings, p is how many beats one swing takes.', 'math', 0.22),
  card('fx', 'Saw sweep', 'steady tone', 'c + A*(x/p mod 1)', { c: center(0.2), A: n('range', 1.5, 0.2, 3, 0.1), p: n('period', 2, 0.5, 8, 0.5) },
    'A ramp that snaps back. x/p mod 1 climbs from 0 to 1 every p beats.', 'math', 0.22),
  card('fx', 'Glide', 'steady tone', 'a + (b - a)/(1 + e^(-k*((x mod 4) - m)))', { a: n('from', 0.2, -2, 2, 0.05), b: n('to', 1.2, -2, 2, 0.05), k: n('sharpness', 4, 0.5, 20, 0.5), m: n('when', 2, 0, 4, 0.25) },
    'An S-curve (a sigmoid): it stays near one note, slides, then stays near another.', 'math', 0.22),
  card('fx', 'Held note', 'steady tone', 'c', { c: center(0) }, 'A constant: the simplest line there is. One number, one pitch.', 'math', 0.25),
];

const uid = () => Math.random().toString(36).slice(2, 9);

export function lineFromCard(c: Card, taken: Line[]): Line {
  const used = new Set(taken.map((l) => l.fn)), names = new Set(taken.map((l) => l.name));
  const first = c.name[0].toUpperCase(), fn = !used.has(first) ? first : [...'FGHJKLMNPQRSTUVW'].find((ch) => !used.has(ch)) ?? first;
  let name = c.name.toLowerCase(), i = 2; while (names.has(name)) name = `${c.name.toLowerCase()} ${i++}`;
  const s = soundOf(c.sound) ?? SOUNDS[0];
  return {
    id: uid(), name, fn, color: COLORS[taken.length % COLORS.length], kind: c.kind, src: c.kind === 'math' ? `${fn}(x) = ${c.src}` : c.src,
    shape: s.shape, tone: [...s.tone], gain: c.gain ?? 0.35, mute: false, nums: structuredClone(c.nums ?? {}), sound: s.id,
    why: c.why || undefined, whySrc: c.why ? (c.kind === 'math' ? `${fn}(x) = ${c.src}` : c.src) : undefined,
  };
}

export const TEMPLATES: { name: string; bpm: number; cards: string[] }[] = [
  { name: 'Techno loop', bpm: 150, cards: ['Kick drop', 'Walking bass', 'Arpeggio', 'Riser'] },
  { name: 'Just a kick', bpm: 140, cards: ['Kick drop'] },
  { name: 'Blank · one held note', bpm: 120, cards: ['Held note'] },
];
