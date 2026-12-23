import type { MidiNote } from '../midi/notes';

const tau = 2 * Math.PI;

export class TestTone {
  private readonly held = new Map<number, Extract<MidiNote, { type: 'on' }>>();
  private readonly smoothing: number;
  private phase = 0;
  private step = 0;
  private gain = 0;
  private targetGain = 0;

  constructor(private readonly sampleRate: number) {
    // Ramp both edges to avoid clicks, even on a quick tap.
    this.smoothing = 1 - Math.exp(-1 / (0.005 * sampleRate));
  }

  handle(event: MidiNote | null) {
    if (event) {
      const key = event.channel * 128 + event.note;
      this.held.delete(key);
      if (event.type === 'on') this.held.set(key, event);
    } else {
      this.held.clear();
    }

    // One voice; releasing the newest key returns to the previous held key.
    let active;
    for (const note of this.held.values()) active = note;
    this.targetGain = active ? 0.15 * active.velocity / 127 : 0;
    if (active) this.step = 440 * 2 ** ((active.note - 69) / 12) / this.sampleRate;
  }

  render(out: Float32Array) {
    for (let i = 0; i < out.length; i++) {
      this.gain += (this.targetGain - this.gain) * this.smoothing;
      if (this.targetGain === 0 && this.gain < 1e-5) {
        this.gain = 0;
        out.fill(0, i);
        break;
      }
      out[i] = Math.sin(tau * this.phase) * this.gain;
      this.phase += this.step;
      if (this.phase >= 1) this.phase -= Math.floor(this.phase);
    }
  }
}
