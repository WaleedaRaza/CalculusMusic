import type { MidiNote } from '../midi/notes';
import { TestTone } from './test-tone';

class TestToneProcessor extends AudioWorkletProcessor {
  private readonly tone = new TestTone(sampleRate);

  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<MidiNote | null>) => this.tone.handle(event.data);
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
    const channel = outputs[0]?.[0];
    if (channel) this.tone.render(channel);
    return true;
  }
}

registerProcessor('test-tone', TestToneProcessor);
