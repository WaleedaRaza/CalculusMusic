// The speaker's side: s(t) = Σ A(t) · Σ hₙ sin(n · 2π ∫ f dt). One function, used live and for export.
import { RES } from './lines';

export interface Voice {
  id: string; y: Float32Array; env: Float32Array; on: Uint8Array; tone: number[]; gain: number; mute: boolean;
  smpId?: string; root?: number; // an uploaded sound, and the pitch at which it plays unchanged
  ph: number; e: number; fr: number; last: number; pos: number; smp?: Sample;
}
export interface Sample { data: Float32Array; sr: number }
export type VoiceData = Pick<Voice, 'id' | 'y' | 'env' | 'on' | 'tone' | 'gain' | 'mute' | 'smpId' | 'root'>;

export const newVoice = (d: VoiceData, old?: Voice, samples?: Map<string, Sample>): Voice =>
  ({ ...d, ph: old?.ph ?? 0, e: old?.e ?? 0, fr: old?.fr ?? 100, last: old?.last ?? -1, pos: old?.pos ?? 1e12, smp: d.smpId ? samples?.get(d.smpId) : undefined });

/** Fill `out` starting at beat `b0`. The loop is `beats` long. */
export function render(out: Float32Array, voices: Voice[], b0: number, beatsPerSample: number, beats: number, sr: number) {
  const smooth = 1 - Math.exp(-1 / (0.0012 * sr)), nyq = sr * 0.45, TAU = 2 * Math.PI;
  for (let i = 0; i < out.length; i++) {
    let b = b0 + i * beatsPerSample;
    b -= beats * Math.floor(b / beats);
    const pos = b * RES;
    let s = 0;
    for (const v of voices) {
      const n = v.y.length;
      let k = pos | 0; if (k >= n) k = n - 1;
      let y = v.y[k], target = 0;
      if (y === y && !v.mute) {
        target = v.env[k];
        const k1 = k + 1 < n ? k + 1 : 0, y1 = v.y[k1];
        if (y1 === y1 && !v.on[k1]) y += (y1 - y) * (pos - k); // glide smoothly between table points
        if (v.on[k] && v.last !== k) { v.pos = 0; if (v.e < 0.05) v.ph = 0; } // a fresh note starts its wave from zero
        if (v.smp) target = 1;
        v.fr = 130.81 * Math.pow(2, y);
      }
      v.last = k;
      v.e += (target - v.e) * smooth;
      if (v.e < 0.0005) continue;
      if (v.smp) { // play the uploaded sound, faster for higher notes
        const d = v.smp.data, p = Math.floor(v.pos);
        if (p + 1 < d.length) s += v.e * (d[p] + (d[p + 1] - d[p]) * (v.pos - p)) * v.gain;
        v.pos += (v.fr / (130.81 * Math.pow(2, v.root ?? 0))) * (v.smp.sr / sr);
        continue;
      }
      v.ph += (TAU * v.fr) / sr;
      if (v.ph > 1e4) v.ph -= TAU * Math.floor(v.ph / TAU);
      let w = 0, sum = 0;
      for (let h = 0; h < 8; h++) {
        const a = v.tone[h];
        if (!a) continue;
        sum += a;
        if (v.fr * (h + 1) < nyq) w += a * Math.sin(v.ph * (h + 1));
      }
      if (sum) s += (v.e * w * v.gain) / sum;
    }
    out[i] = Math.tanh(s * 0.9) * 0.5;
  }
}
