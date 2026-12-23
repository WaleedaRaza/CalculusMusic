import { newVoice, render, type Sample, type Voice, type VoiceData } from './synth';

type Msg =
  | { type: 'voices'; voices: VoiceData[]; beats: number }
  | { type: 'transport'; playing: boolean; tRef: number; bpm: number; beats: number }
  | { type: 'rec'; samples: number }
  | { type: 'sample'; id: string; data: Float32Array; sr: number };

class BenchProcessor extends AudioWorkletProcessor {
  private voices: Voice[] = [];
  private samples = new Map<string, Sample>();
  private playing = false;
  private tRef = 0;
  private bpm = 150;
  private beats = 16;
  private rec: Float32Array | null = null;
  private recAt = 0;
  private recBeat = 0;

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<Msg>) => {
      const m = e.data;
      if (m.type === 'voices') {
        const old = new Map(this.voices.map((v) => [v.id, v]));
        this.voices = m.voices.map((d) => newVoice(d, old.get(d.id), this.samples));
        this.beats = m.beats;
      } else if (m.type === 'transport') {
        this.playing = m.playing; this.tRef = m.tRef; this.bpm = m.bpm; this.beats = m.beats;
      } else if (m.type === 'sample') { this.samples.set(m.id, { data: m.data, sr: m.sr }); for (const v of this.voices) if (v.smpId === m.id) v.smp = this.samples.get(m.id); }
      else if (m.samples > 0) { this.rec = new Float32Array(m.samples); this.recAt = 0; }
      else this.rec = null;
    };
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
    const out = outputs[0]?.[0];
    if (!out) return true;
    if (!this.playing) { out.fill(0); return true; }
    const b0 = ((currentTime - this.tRef) * this.bpm) / 60;
    render(out, this.voices, b0, this.bpm / 60 / sampleRate, this.beats, sampleRate);
    if (this.rec) {
      if (this.recAt === 0) this.recBeat = b0 - this.beats * Math.floor(b0 / this.beats);
      const room = Math.min(out.length, this.rec.length - this.recAt);
      this.rec.set(out.subarray(0, room), this.recAt);
      this.recAt += room;
      if (this.recAt >= this.rec.length) {
        this.port.postMessage({ audio: this.rec, startBeat: this.recBeat }, [this.rec.buffer]);
        this.rec = null;
      }
    }
    return true;
  }
}

registerProcessor('bench', BenchProcessor);
