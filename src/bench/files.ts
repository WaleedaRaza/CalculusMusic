// Files for Logic and Ableton: WAV for anything, MIDI for lines made of held notes, one zip to carry them.
import { RES, type Table } from './lines';
import { newVoice, render, type Sample, type VoiceData } from './synth';

const str = (s: string) => [...s].map((c) => c.charCodeAt(0) & 0x7f);
const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const u16 = (n: number) => [n & 255, (n >> 8) & 255];

/** 16-bit mono WAV. */
export function wav(audio: Float32Array, sr: number): Uint8Array {
  const out = new Uint8Array(44 + audio.length * 2), v = new DataView(out.buffer);
  out.set([...str('RIFF'), ...u32(36 + audio.length * 2), ...str('WAVEfmt '), ...u32(16), ...u16(1), ...u16(1), ...u32(sr), ...u32(sr * 2), ...u16(2), ...u16(16), ...str('data'), ...u32(audio.length * 2)]);
  for (let i = 0; i < audio.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, audio[i])) * 32767, true);
  return out;
}

export interface MidiNote { start: number; dur: number; note: number }

/** The held notes in a table. C3 (y = 0) is MIDI note 48. */
export function midiNotes(t: Table): MidiNote[] {
  const notes = t.segs.map((s) => ({ start: s.a / RES, dur: (s.b - s.a) / RES, note: 48 + Math.round(s.y0 * 12) }));
  const first = notes[0], last = notes[notes.length - 1];
  if (notes.length > 1 && !t.on[0] && t.segs[0].a === 0 && t.segs[t.segs.length - 1].b === t.n && first.note === last.note) { last.dur += first.dur; notes.shift(); }
  return notes.filter((n) => n.note >= 0 && n.note <= 127);
}

const varLen = (n: number) => { const b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; };

/** A one-track Standard MIDI File, 480 ticks per beat, padded to the full loop so it loops cleanly. */
export function midi(notes: MidiNote[], bpm: number, beats: number, name: string): Uint8Array {
  const PPQ = 480, evs: { t: number; d: number[] }[] = [];
  for (const n of notes) {
    const a = Math.round(n.start * PPQ), b = Math.max(a + 1, Math.round((n.start + n.dur) * PPQ) - 1);
    evs.push({ t: a, d: [0x90, n.note, 100] }, { t: b, d: [0x80, n.note, 0] });
  }
  evs.sort((x, y) => x.t - y.t || x.d[0] - y.d[0]);
  const us = Math.round(60e6 / bpm);
  const trk = [0, 0xff, 0x03, ...varLen(name.length), ...str(name), 0, 0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255, 0, 0xff, 0x58, 4, 4, 2, 24, 8];
  let at = 0;
  for (const e of evs) { trk.push(...varLen(e.t - at), ...e.d); at = e.t; }
  trk.push(...varLen(Math.max(0, beats * PPQ - at)), 0xff, 0x2f, 0);
  const be32 = (n: number) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  return new Uint8Array([...str('MThd'), ...be32(6), 0, 0, 0, 1, PPQ >> 8, PPQ & 255, ...str('MTrk'), ...be32(trk.length), ...trk]);
}

/** One line rendered to audio. It plays the loop twice and keeps the second pass, so tails wrap. */
export function renderLoop(voices: VoiceData[], bpm: number, beats: number, sr: number, samples?: Map<string, Sample>): Float32Array {
  const n = Math.round((beats * 60 * sr) / bpm), buf = new Float32Array(n * 2);
  render(buf, voices.map((v) => newVoice({ ...v, mute: false }, undefined, samples)), 0, bpm / 60 / sr, beats, sr);
  return buf.slice(n);
}

let crcT: Uint32Array | null = null;
function crc32(d: Uint8Array) {
  if (!crcT) { crcT = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[i] = c >>> 0; } }
  let c = 0xffffffff;
  for (let i = 0; i < d.length; i++) c = crcT[(c ^ d[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A plain zip (no compression). */
export function zip(files: { name: string; data: Uint8Array }[]): Blob {
  const parts: Uint8Array[] = [], central: number[] = [];
  let off = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), crc = crc32(f.data);
    const meta = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(f.data.length), ...u32(f.data.length), ...u16(name.length), ...u16(0)];
    parts.push(new Uint8Array([...u32(0x04034b50), ...meta]), name, f.data);
    central.push(...u32(0x02014b50), ...u16(20), ...meta, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off), ...name);
    off += 30 + name.length + f.data.length;
  }
  parts.push(new Uint8Array([...central, ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(central.length), ...u32(off), ...u16(0)]));
  return new Blob(parts as BlobPart[], { type: 'application/zip' });
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
