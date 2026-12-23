import { describe, expect, it } from 'vitest';
import { TestTone } from './test-tone';

const sampleRate = 48_000;
const a = { type: 'on', channel: 0, note: 69, velocity: 127 } as const;
const b = { ...a, note: 81 }; // A5, an octave above A4

function render(tone: TestTone) {
  const signal = new Float32Array(sampleRate / 10);
  tone.render(signal);
  return signal;
}

function peak(signal: Float32Array) {
  return signal.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
}

function positiveCrossings(signal: Float32Array) {
  return signal.reduce((n, value, i) => n + Number(i > 0 && signal[i - 1] <= 0 && value > 0), 0);
}

describe('MIDI test tone', () => {
  it('starts silent and plays A4 at about 440 Hz at a quiet level', () => {
    const tone = new TestTone(sampleRate);
    expect(peak(render(tone))).toBe(0);
    tone.handle(a);
    const signal = render(tone);
    expect(positiveCrossings(signal)).toBe(44);
    expect(peak(signal)).toBeCloseTo(0.15);
  });

  it('changes level with strike velocity', () => {
    const tone = new TestTone(sampleRate);
    tone.handle({ ...a, velocity: 32 });
    expect(peak(render(tone))).toBeCloseTo(0.15 * 32 / 127);
  });

  it('returns to the held key when the most recent key is released', () => {
    const tone = new TestTone(sampleRate);
    tone.handle(a);
    tone.handle(b);
    expect(positiveCrossings(render(tone))).toBe(88);
    tone.handle({ type: 'off', channel: b.channel, note: b.note });
    expect(positiveCrossings(render(tone))).toBe(44);
  });

  it.each([{ type: 'off', channel: 0, note: 69 } as const, null])(
    'fades to silence on release or input reset (%j)',
    (event) => {
      const tone = new TestTone(sampleRate);
      tone.handle(a);
      render(tone);
      tone.handle(event);
      expect(peak(render(tone))).toBeGreaterThan(0);
      expect(peak(render(tone))).toBe(0);
    },
  );
});
